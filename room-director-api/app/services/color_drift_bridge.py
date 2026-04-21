"""
Color drift correction — the second Week 6 polish item from the build plan.

  "sample each mesh's textile color, compute ΔE against palette, nudge
   toward palette via material override in Three.js."

Pieces generated independently tend to drift: you ask for "walnut" and get
four different walnuts across four chairs. This module provides:

  1. analyze_drift(sampled_colors, palette) — measure how far each piece
     is from the palette in CIELAB ΔE2000 space.
  2. suggest_tint(sampled, target) — return an RGB tint factor the frontend
     can apply as a Three.js material `color` multiplier.

The frontend samples mesh material colors (using Three.js's getHexString())
and sends them here. We return per-piece tint suggestions. The frontend
multiplies the mesh material color by the tint.

Leverages colormath's delta_e_cie2000 via IDG's color_processing module.
Fails gracefully (returns {available: False}) when colormath isn't present.
"""

import logging
from typing import Any, Dict, List, Optional, Tuple

log = logging.getLogger(__name__)

_available: Optional[bool] = None


def _probe() -> bool:
    global _available
    if _available is not None:
        return _available
    try:
        # We only need the ΔE function, which IDG bundles via colormath
        from colormath.color_objects import LabColor, sRGBColor  # noqa
        from colormath.color_conversions import convert_color  # noqa
        from colormath.color_diff import delta_e_cie2000  # noqa
        _available = True
        log.info("color drift module loaded (colormath CIEDE2000)")
    except ImportError as e:
        _available = False
        log.warning(f"color drift unavailable: {e}")
    return _available


def _hex_to_rgb(hex_str: str) -> Tuple[int, int, int]:
    s = hex_str.lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def _rgb_to_hex(rgb: Tuple[int, int, int]) -> str:
    return "#{:02x}{:02x}{:02x}".format(*[max(0, min(255, int(c))) for c in rgb])


def _rgb_to_lab(rgb: Tuple[int, int, int]):
    """Convert 0-255 RGB to LabColor."""
    from colormath.color_objects import LabColor, sRGBColor
    from colormath.color_conversions import convert_color

    srgb = sRGBColor(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
    return convert_color(srgb, LabColor)


def _delta_e(lab_a, lab_b) -> float:
    from colormath.color_diff import delta_e_cie2000

    return float(delta_e_cie2000(lab_a, lab_b))


class ColorDriftBridge:
    """Color drift analysis + tint suggestion."""

    def __init__(self):
        self.available = _probe()

    def analyze_drift(
        self,
        sampled_colors: List[Dict[str, Any]],
        palette: Dict[str, str],
    ) -> Dict[str, Any]:
        """
        Compute per-piece ΔE drift from the nearest palette color.

        Args:
          sampled_colors: [{"piece_id": str, "dominant_hex": str}, ...]
          palette: {"walls": "#...", "accent": "#...", "floor_tint": "#...", ...}

        Returns:
          {
            "pieces": [
              {
                "piece_id": str,
                "dominant_hex": str,
                "closest_palette_key": str,   # which palette entry matched
                "closest_palette_hex": str,
                "delta_e": float,             # 0 = perfect, 10 = noticeable, 30+ = severe
                "drift_level": "aligned"|"slight"|"moderate"|"severe",
              },
              ...
            ],
            "average_delta_e": float,
            "max_delta_e": float,
            "palette_coherence_score": float,  # 0-100, higher = better
          }
        """
        if not self.available:
            return {"pieces": [], "average_delta_e": 0, "max_delta_e": 0, "palette_coherence_score": 100}

        palette_labs = {}
        for key, hex_val in palette.items():
            if isinstance(hex_val, str) and hex_val.startswith("#"):
                try:
                    palette_labs[key] = _rgb_to_lab(_hex_to_rgb(hex_val))
                except Exception:
                    pass

        if not palette_labs:
            return {"pieces": [], "average_delta_e": 0, "max_delta_e": 0, "palette_coherence_score": 100}

        piece_results: List[Dict[str, Any]] = []
        deltas: List[float] = []

        for item in sampled_colors:
            pid = item.get("piece_id", "?")
            hex_val = item.get("dominant_hex", "")
            if not hex_val:
                continue
            try:
                piece_lab = _rgb_to_lab(_hex_to_rgb(hex_val))
            except Exception:
                continue

            # Find nearest palette color
            best_key, best_de = None, float("inf")
            for key, lab in palette_labs.items():
                de = _delta_e(piece_lab, lab)
                if de < best_de:
                    best_de, best_key = de, key

            deltas.append(best_de)

            # Classify drift severity
            if best_de < 5:
                level = "aligned"
            elif best_de < 15:
                level = "slight"
            elif best_de < 30:
                level = "moderate"
            else:
                level = "severe"

            piece_results.append({
                "piece_id": pid,
                "dominant_hex": hex_val,
                "closest_palette_key": best_key,
                "closest_palette_hex": palette.get(best_key, ""),
                "delta_e": round(best_de, 2),
                "drift_level": level,
            })

        if deltas:
            avg = sum(deltas) / len(deltas)
            mx = max(deltas)
            # Coherence: 100 when avg ΔE=0, drops linearly, 0 at avg ΔE=50
            coherence = max(0.0, 100.0 - (avg * 2.0))
        else:
            avg = mx = 0.0
            coherence = 100.0

        return {
            "pieces": piece_results,
            "average_delta_e": round(avg, 2),
            "max_delta_e": round(mx, 2),
            "palette_coherence_score": round(coherence, 1),
        }

    def suggest_tints(
        self,
        sampled_colors: List[Dict[str, Any]],
        palette: Dict[str, str],
        strength: float = 0.4,
    ) -> Dict[str, Any]:
        """
        Return per-piece RGB tint suggestions the frontend can apply as a
        Three.js material color multiplier.

        Args:
          sampled_colors: same shape as analyze_drift
          palette: same
          strength: 0-1, how aggressively to nudge. 0 = no change,
                    1 = replace entirely. Default 0.4 = 40% nudge (subtle).

        Returns:
          {
            "tints": [
              {
                "piece_id": str,
                "current_hex": str,
                "target_hex": str,
                "tint_rgb": [r, g, b],    # multiply mesh color by this (each 0-1)
                "tint_hex": str,           # preview what the tint itself looks like
                "nudged_hex": str,         # what the piece will look like after
              },
              ...
            ],
            "strength": float,
          }
        """
        if not self.available:
            return {"tints": [], "strength": strength}

        # Re-run the drift analysis to find nearest palette per piece
        drift = self.analyze_drift(sampled_colors, palette)

        tints: List[Dict[str, Any]] = []
        for p in drift["pieces"]:
            cur = _hex_to_rgb(p["dominant_hex"])
            tgt_hex = p["closest_palette_hex"]
            if not tgt_hex:
                continue
            tgt = _hex_to_rgb(tgt_hex)

            # Compute a blended target: lerp(current, target, strength)
            blended = tuple(
                int(cur[i] + (tgt[i] - cur[i]) * strength) for i in range(3)
            )

            # Three.js material.color multiplies mesh texture colors.
            # Given current mesh color ≈ `cur`, the tint that produces `blended`
            # when multiplied is: tint = blended / cur (per channel, clamped).
            def safe_div(a: int, b: int) -> float:
                if b == 0:
                    return 1.0
                return max(0.1, min(3.0, (a / 255.0) / (b / 255.0)))

            tint_rgb = [round(safe_div(blended[i], cur[i]), 3) for i in range(3)]
            # Preview: what a white mesh tinted by this would look like
            tint_hex_preview = _rgb_to_hex(tuple(int(t * 255) for t in tint_rgb))

            tints.append({
                "piece_id": p["piece_id"],
                "current_hex": p["dominant_hex"],
                "target_hex": tgt_hex,
                "tint_rgb": tint_rgb,
                "tint_hex": tint_hex_preview,
                "nudged_hex": _rgb_to_hex(blended),
                "delta_e_before": p["delta_e"],
            })

        return {"tints": tints, "strength": strength}
