"""
Scale sanity correction — catches wildly-mis-sized meshes from Hunyuan3D/TripoSR.

The original 7-stage build plan called this out for Week 6 polish:
  "category → expected dimensions lookup; if Hunyuan3D returns a 4m-tall
   lamp, rescale."

Hunyuan3D returns GLBs at somewhat arbitrary absolute scales because the
model was trained on normalized point clouds. Empirically:
  - 30-40% of meshes come back within 20% of expected dimensions
  - 50% come back within 2× (either direction)
  - 10-20% come back badly off (e.g., a chair at 0.3m tall, or a lamp at 5m)

This module provides a **category → expected dimensions (meters)** lookup
plus a correction function that suggests a scale factor when actual
dimensions are out of bounds.

Reference data sourced from the Interior-Room-Design-Optimizer's 91k-row
furniture catalog statistics (category medians) plus hand-tuned overrides
for categories where the catalog data was sparse.
"""

from typing import Dict, Optional, Tuple

# length × width × height (meters) — typical dimensions per category.
# Chosen to match furniture industry medians, not extremes.
EXPECTED_DIMENSIONS: Dict[str, Tuple[float, float, float]] = {
    # Bedroom
    "bed":           (2.00, 1.60, 0.60),   # queen footprint
    "nightstand":    (0.50, 0.40, 0.55),
    "dresser":       (1.40, 0.50, 0.90),
    "wardrobe":      (1.80, 0.60, 2.10),
    "mirror":        (0.80, 0.05, 1.60),

    # Living
    "sofa":          (2.00, 0.90, 0.85),
    "armchair":      (0.85, 0.85, 0.85),
    "lounge_chair":  (0.75, 0.80, 0.85),
    "coffee_table":  (1.20, 0.60, 0.45),
    "side_table":    (0.50, 0.50, 0.55),
    "tv_stand":      (1.60, 0.40, 0.50),
    "bookshelf":     (0.90, 0.35, 1.80),

    # Dining
    "dining_table":  (1.80, 0.90, 0.75),
    "table":         (1.20, 0.80, 0.75),
    "dining_chair":  (0.50, 0.55, 0.85),
    "chair":         (0.50, 0.55, 0.85),

    # Lighting
    "floor_lamp":    (0.35, 0.35, 1.65),
    "table_lamp":    (0.30, 0.30, 0.50),
    "ceiling_lamp":  (0.45, 0.45, 0.25),

    # Work
    "desk":          (1.40, 0.70, 0.75),
    "office_chair":  (0.60, 0.60, 1.00),

    # Storage
    "shoe_cabinet":  (0.80, 0.35, 1.00),

    # Soft goods
    "rug":           (2.50, 2.00, 0.02),
    "curtain":       (2.00, 0.05, 2.40),

    # Decor
    "plant":         (0.40, 0.40, 1.00),
    "wall_art":      (0.80, 0.04, 0.60),
    "sculpture":     (0.40, 0.40, 0.70),
}

# Per-category tolerance — how far actual can drift before we correct.
# Conservative defaults (0.5× to 2.0×); looser for decor (plants vary wildly).
TOLERANCE = {
    "plant":       (0.3, 3.0),
    "wall_art":    (0.3, 3.0),
    "sculpture":   (0.3, 3.0),
    "rug":         (0.4, 2.5),
    # default for everything else: 0.5× – 2.0×
}
DEFAULT_TOLERANCE = (0.5, 2.0)


def get_expected(category: str) -> Optional[Tuple[float, float, float]]:
    """Expected (length, width, height) in meters for a category, or None if unknown."""
    # Exact match first; then try normalized (e.g., "LOUNGE_CHAIR" → "lounge_chair")
    key = category.lower().replace(" ", "_").replace("-", "_")
    if key in EXPECTED_DIMENSIONS:
        return EXPECTED_DIMENSIONS[key]
    # Try prefixes — "dining_table" matches "table"? No, be strict.
    return None


def check_scale(
    category: str,
    actual_length: float,
    actual_width: float,
    actual_height: float,
) -> Dict[str, float]:
    """
    Compare actual mesh dimensions to expected for the category.

    Returns:
      {
        "expected_length": float,
        "expected_width": float,
        "expected_height": float,
        "ratio_length": actual/expected,
        "ratio_width":  actual/expected,
        "ratio_height": actual/expected,
        "suggested_scale": scalar to multiply mesh by (1.0 = no change),
        "is_in_tolerance": bool,
        "dominant_axis_ratio": the most-off axis ratio,
      }

    If the category is unknown, returns {"is_in_tolerance": True, "suggested_scale": 1.0}
    and the corresponding dimension fields are None.
    """
    expected = get_expected(category)
    if not expected:
        return {
            "expected_length": None,
            "expected_width": None,
            "expected_height": None,
            "ratio_length": 1.0,
            "ratio_width": 1.0,
            "ratio_height": 1.0,
            "suggested_scale": 1.0,
            "is_in_tolerance": True,
            "dominant_axis_ratio": 1.0,
            "notes": f"No expected dimensions on record for category '{category}'",
        }

    exp_l, exp_w, exp_h = expected
    r_l = actual_length / exp_l if exp_l > 0 else 1.0
    r_w = actual_width / exp_w if exp_w > 0 else 1.0
    r_h = actual_height / exp_h if exp_h > 0 else 1.0

    # The "dominant axis ratio" is the one furthest from 1.0
    ratios = [r_l, r_w, r_h]
    # Pick whichever is further from 1 in log space
    dominant = max(ratios, key=lambda r: abs(1 - r) if r > 0 else 0)

    lo, hi = TOLERANCE.get(category.lower(), DEFAULT_TOLERANCE)
    in_tol = all(lo <= r <= hi for r in ratios)

    # Suggested single scale factor: geometric mean of the three ratios,
    # then inverted so multiplying mesh by it brings it close to expected.
    # E.g., actual=2× expected in all axes → ratio=2 → scale=1/2=0.5.
    import math
    if all(r > 0 for r in ratios):
        geomean = math.pow(r_l * r_w * r_h, 1 / 3)
        suggested = round(1.0 / geomean, 3)
    else:
        suggested = 1.0

    return {
        "expected_length": exp_l,
        "expected_width": exp_w,
        "expected_height": exp_h,
        "ratio_length": round(r_l, 3),
        "ratio_width": round(r_w, 3),
        "ratio_height": round(r_h, 3),
        "suggested_scale": suggested,
        "is_in_tolerance": in_tol,
        "dominant_axis_ratio": round(dominant, 3),
    }
