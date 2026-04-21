"""
Layout quality bridge — surfaces layout-scoring signals from all three repos.

Data sources:
  - master/rules/reward_components: 4 component scorers (alignment, clearance,
    window_bonus, rotation_bonus). Return per-component floats.
  - v1/tools/advanced_metrics: aggregate layout metrics (density, balance,
    type_diversity, average_spacing).

Both use v2's Furniture dataclass (dataclass-compatible shapes work).

Unlike v2's RuleIntegratedScorer (which produces a single opaque number),
this bridge gives you a per-component breakdown so the UI can show
"alignment: strong, clearance: weak, window proximity: great" — i.e.
*why* a layout scored what it did.
"""

import logging
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)


_available: Optional[bool] = None


def _probe() -> bool:
    """Check if master reward components + v1 metrics imported successfully."""
    global _available
    if _available is not None:
        return _available
    try:
        from master_rules_rewards import alignment, clearance, window_bonus, rotation_bonus  # noqa
        from v1_metrics.advanced_metrics import compute_layout_metrics  # noqa
        _available = True
        log.info("layout quality modules loaded (4 reward components + v1 metrics)")
    except ImportError as e:
        log.warning(f"layout quality modules unavailable: {e}")
        _available = False
    return _available


class LayoutQualityBridge:
    """Wraps master reward components + v1 metrics behind a clean API."""

    def __init__(self):
        self.available = _probe()

    # ==================================================================
    # Per-component reward breakdown
    # ==================================================================

    def score_breakdown(
        self,
        scene_dict: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Run each reward component and return a structured breakdown.

        Returns:
          {
            "components": {
              "alignment":      {"score": 3.2, "max": 5.0, "issues": []},
              "clearance":      {"score": 2.1, "max": 5.0, "issues": [...]},
              "window_bonus":   {"score": 1.8, "max": 3.0, "issues": []},
              "rotation_bonus": {"score": 0.5, "max": 2.0, "issues": []},
            },
            "total": 7.6,
            "max_total": 15.0,
            "normalized": 0.51,  # total/max_total in [0,1]
          }
        """
        if not self.available:
            return {"components": {}, "total": 0.0, "normalized": 0.0, "notes": ["Layout quality modules unavailable"]}

        # Rebuild v2-style Furniture objects from our scene dict
        layout = self._scene_to_furniture_list(scene_dict)
        if not layout:
            return {
                "components": {},
                "total": 0.0,
                "normalized": 0.0,
                "notes": ["Empty scene"],
            }

        components: Dict[str, Dict[str, Any]] = {}

        # 1. Alignment — re-runs align_all_items; we count how many items moved
        try:
            from master_rules_rewards.alignment import align_all_items
            pre_positions = [(f.id, f.x, f.y, f.rotation) for f in layout]
            aligned = align_all_items(list(layout))  # mutates a copy
            post_positions = [(f.id, f.x, f.y, f.rotation) for f in aligned]
            moved = sum(1 for a, b in zip(pre_positions, post_positions) if a != b)
            # Score: fewer "needed-to-move" items = more already aligned
            score = max(0.0, 5.0 - moved * 0.5)
            components["alignment"] = {
                "score": round(score, 2),
                "max": 5.0,
                "issues": [f"{moved} item(s) could be better aligned"] if moved else [],
            }
        except Exception as e:
            components["alignment"] = {"score": 0.0, "max": 5.0, "issues": [f"error: {e}"]}

        # 2. Clearance — check_all_clearances(layout, room) where room has .doors/.windows
        #    and each furniture needs .polygon. Build a shim room + attach polygons.
        try:
            from master_rules_rewards.clearance import check_all_clearances
            from shapely.geometry import Polygon
            from shapely.affinity import rotate as shapely_rotate

            # Attach a .polygon property to each Furniture for the duration
            def _attach_polygon(f):
                cx = f.x + f.width / 2
                cy = f.y + f.height / 2
                base = Polygon([
                    (f.x, f.y),
                    (f.x + f.width, f.y),
                    (f.x + f.width, f.y + f.height),
                    (f.x, f.y + f.height),
                ])
                if getattr(f, "rotation", 0):
                    base = shapely_rotate(base, f.rotation, origin=(cx, cy))
                f.polygon = base
                # clearance.py does .buffer(self.clearance) in get_buffered_polygon;
                # safe default so check_all_clearances' internal calls don't KeyError
                if not hasattr(f, "clearance"):
                    f.clearance = 0.5

            for f in layout:
                _attach_polygon(f)

            # Shim a room object with .doors / .windows lists of [x,y,w,h]
            class _RoomShim:
                doors = room_config.get("doors", [])
                windows_rect = room_config.get("windows", [])
                windows = windows_rect  # clearance uses .windows

            issues = check_all_clearances(layout, _RoomShim())
            n_issues = len(issues) if issues else 0
            score = max(0.0, 5.0 - n_issues * 0.5)
            components["clearance"] = {
                "score": round(score, 2),
                "max": 5.0,
                "issues": [getattr(i, "message", str(i)) for i in (issues or [])][:5],
            }
        except Exception as e:
            components["clearance"] = {"score": 0.0, "max": 5.0, "issues": [f"error: {e}"]}

        # 3. Window proximity bonus — signature: (furniture, windows_as_xy_tuples, max_distance)
        try:
            from master_rules_rewards.window_bonus import get_window_proximity_reward
            # Convert rect windows [x,y,w,h] to center points [(cx,cy), ...]
            window_rects = room_config.get("windows", [])
            window_centers = [
                (r[0] + r[2] / 2, r[1] + r[3] / 2)
                for r in window_rects
                if isinstance(r, (list, tuple)) and len(r) >= 4
            ]
            score = 0.0
            if window_centers:
                # Only reward items that benefit from window proximity (desk, bed, sofa, dining)
                window_hungry = {"desk", "bed", "sofa", "table", "dining_set"}
                relevant = [f for f in layout if str(f.type).lower() in window_hungry]
                for f in relevant or layout:
                    try:
                        score += float(get_window_proximity_reward(f, window_centers) or 0.0)
                    except Exception:
                        pass
                # Scale to 0..3
                score = min(3.0, score / max(1, len(relevant or layout)) * 3)
            components["window_bonus"] = {
                "score": round(score, 2),
                "max": 3.0,
                "issues": [] if window_centers else ["No windows in room"],
            }
        except Exception as e:
            components["window_bonus"] = {"score": 0.0, "max": 3.0, "issues": [f"error: {e}"]}

        # 4. Rotation alignment bonus — signature: (furniture, target_angle, threshold)
        #    Target angle is cardinal: pick nearest of {0, 90, 180, 270} for each piece.
        try:
            from master_rules_rewards.rotation_bonus import get_rotation_alignment_reward
            score = 0.0
            cardinals = [0, 90, 180, 270]
            for f in layout:
                rot = getattr(f, "rotation", 0) or 0
                nearest = min(cardinals, key=lambda a: min(abs(rot - a), 360 - abs(rot - a)))
                try:
                    score += float(get_rotation_alignment_reward(f, nearest, threshold=20) or 0.0)
                except Exception:
                    pass
            # Scale to 0..2 (each item contributes 0..1)
            score = min(2.0, score / max(1, len(layout)) * 2)
            components["rotation_bonus"] = {
                "score": round(score, 2),
                "max": 2.0,
                "issues": [],
            }
        except Exception as e:
            components["rotation_bonus"] = {"score": 0.0, "max": 2.0, "issues": [f"error: {e}"]}

        total = sum(c["score"] for c in components.values())
        max_total = sum(c["max"] for c in components.values())
        normalized = total / max_total if max_total else 0.0

        return {
            "components": components,
            "total": round(total, 2),
            "max_total": max_total,
            "normalized": round(normalized, 3),
        }

    # ==================================================================
    # Aggregate layout metrics (from v1's advanced_metrics)
    # ==================================================================

    def layout_metrics(
        self,
        scene_dict: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Run v1's compute_layout_metrics.

        Returns:
          {
            "density":          0.35,   # furniture area / room area
            "balance":           0.78,   # 1 - distance from centroid to center
            "type_diversity":    4,      # distinct furniture categories
            "average_spacing":   1.2,    # meters, avg pairwise distance
          }
        """
        if not self.available:
            return {"density": 0, "balance": 0, "type_diversity": 0, "average_spacing": 0}

        try:
            from v1_metrics.advanced_metrics import compute_layout_metrics

            # v1's fn expects a list of dicts with x, y, width, height, type
            items: List[Dict[str, Any]] = []
            for p in scene_dict.get("pieces", []):
                dims = p.get("dimensions") or p.get("dimensions_hint") or {}
                pos = p.get("position") or {}
                items.append({
                    "type": p.get("category", "unknown"),
                    "x": pos.get("x", 0) - dims.get("length", 1) / 2,  # center → bottom-left
                    "y": pos.get("y", 0) - dims.get("width", 1) / 2,
                    "width": dims.get("length", 1),
                    "height": dims.get("width", 1),
                })

            room_w = room_config.get("room_width", 4.0)
            room_h = room_config.get("room_height", 4.0)
            metrics = compute_layout_metrics(items, room_w, room_h)
            return {
                "density": round(float(metrics.get("density", 0)), 3),
                "balance": round(float(metrics.get("balance", 0)), 3),
                "type_diversity": int(metrics.get("type_diversity", 0)),
                "average_spacing": round(float(metrics.get("average_spacing", 0)), 3),
            }
        except Exception as e:
            log.warning(f"layout_metrics failed: {e}")
            return {"density": 0, "balance": 0, "type_diversity": 0, "average_spacing": 0}

    # ==================================================================
    # Helpers
    # ==================================================================

    @staticmethod
    def _scene_to_furniture_list(scene_dict: Dict[str, Any]) -> List[Any]:
        """Convert our AssembledScene pieces back to v2 Furniture objects."""
        try:
            from core.furniture import Furniture
        except ImportError:
            return []

        out: List[Any] = []
        for i, p in enumerate(scene_dict.get("pieces", [])):
            try:
                dims = p.get("dimensions") or p.get("dimensions_hint") or {}
                pos = p.get("position") or {}
                length = dims.get("length", 1.0)
                width = dims.get("width", 1.0)
                f = Furniture(
                    id=p.get("id", f"piece_{i}"),
                    type=p.get("category", "unknown"),
                    x=pos.get("x", 0) - length / 2,
                    y=pos.get("y", 0) - width / 2,
                    width=length,
                    height=width,
                )
                rot = p.get("rotation", {})
                if hasattr(f, "rotation"):
                    f.rotation = rot.get("z_angle", 0.0) if isinstance(rot, dict) else float(rot or 0.0)
                out.append(f)
            except Exception as e:
                log.warning(f"Could not convert piece {p.get('id')}: {e}")
        return out
