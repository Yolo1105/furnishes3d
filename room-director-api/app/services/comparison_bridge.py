"""
Comparison bridge — compare N layouts side-by-side.

Wraps v2's LayoutComparator from main_v2/comparison/. Takes multiple
AssembledScenes (typically variants from the variants endpoint) and
returns a structured comparison report:

  - Per-layout scores + ranking
  - Pairwise differences (which pieces moved between layouts A and B)
  - Recommendations (which layout wins on which dimension)

Pairs naturally with POST /api/variants — run variants, then compare.

Also exposes LayoutMixer for "combine best features from two layouts"
which is a neat UX affordance ("keep layout 1's bed placement but
layout 2's sofa placement").
"""

import logging
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)

_available: Optional[bool] = None


def _probe() -> bool:
    global _available
    if _available is not None:
        return _available
    try:
        from comparison.layout_comparator import LayoutComparator  # noqa
        from comparison.layout_mixer import LayoutMixer  # noqa
        from comparison.compatibility_checker import CompatibilityChecker  # noqa
        _available = True
        log.info("comparison modules loaded (LayoutComparator + LayoutMixer)")
    except ImportError as e:
        _available = False
        log.warning(f"comparison unavailable: {e}")
    return _available


def _scene_to_v2_layout(scene_dict: Dict[str, Any]) -> List[Any]:
    """Convert scene dict → list of v2 Furniture objects."""
    from core.furniture import Furniture

    layout = []
    for p in scene_dict.get("pieces", []):
        dims = p.get("dimensions") or {}
        pos = p.get("position") or {}
        try:
            f = Furniture(
                id=p.get("id", "piece"),
                type=p.get("category", "unknown"),
                x=pos.get("x", 0) - dims.get("length", 1) / 2,
                y=pos.get("y", 0) - dims.get("width", 1) / 2,
                width=dims.get("length", 1),
                height=dims.get("width", 1),
            )
            if hasattr(f, "rotation"):
                f.rotation = (p.get("rotation") or {}).get("z_angle", 0)
            layout.append(f)
        except Exception as e:
            log.warning(f"_scene_to_v2_layout: skipped piece: {e}")
    return layout


class ComparisonBridge:
    """Handles /design/compare and /design/mix."""

    def __init__(self):
        self.available = _probe()

    def compare(
        self,
        scenes: List[Dict[str, Any]],
        names: Optional[List[str]] = None,
        room_config: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Compare N scenes. Returns a report with scores + differences.
        """
        if not self.available:
            return {"available": False, "report": {}, "error": "comparison unavailable"}
        if len(scenes) < 2:
            return {"available": True, "report": {}, "error": "need 2+ scenes"}

        try:
            from comparison.layout_comparator import LayoutComparator
        except ImportError as e:
            return {"available": False, "error": str(e), "report": {}}

        # Infer room_config from first scene if not passed
        if room_config is None and scenes:
            room = scenes[0].get("room") or {}
            room_config = {
                "room_width": float(room.get("width_m", 4.0)),
                "room_height": float(room.get("depth_m", 5.0)),
                "wall_height": float(room.get("height_m", 2.7)),
                "doors": [[float(room.get("width_m", 4.0)) / 2, 0.0, 0.9, 0.1]],
                "windows": [],
                "shape": room.get("shape", "rectangle"),
            }

        try:
            comparator = LayoutComparator(room_config)
            layouts = [_scene_to_v2_layout(s) for s in scenes]
            report = comparator.compare_layouts(layouts, names)
            return {"available": True, "report": self._normalize_report(report)}
        except Exception as e:
            log.exception("compare failed")
            return {"available": False, "error": str(e), "report": {}}

    def mix(
        self,
        scene_a: Dict[str, Any],
        scene_b: Dict[str, Any],
        keep_from_a: List[str],
        room_config: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Combine features from two layouts.

        `keep_from_a`: list of piece_ids to take from A's positions;
        everything else comes from B. Returns a merged layout.
        """
        if not self.available:
            return {"available": False, "error": "comparison unavailable"}

        try:
            # LayoutMixer is the v2 class for this — but it may have a different
            # mixing strategy than our simple by-piece-id approach. Start with
            # the simple approach; fall back to mixer if present.
            a_pieces = {p["id"]: p for p in scene_a.get("pieces", [])}
            b_pieces = {p["id"]: p for p in scene_b.get("pieces", [])}
            mixed_pieces = []
            for pid in a_pieces.keys() | b_pieces.keys():
                if pid in keep_from_a and pid in a_pieces:
                    mixed_pieces.append(a_pieces[pid])
                elif pid in b_pieces:
                    mixed_pieces.append(b_pieces[pid])
                elif pid in a_pieces:
                    mixed_pieces.append(a_pieces[pid])
            return {
                "available": True,
                "mixed_scene": {**scene_a, "pieces": mixed_pieces},
            }
        except Exception as e:
            log.exception("mix failed")
            return {"available": False, "error": str(e)}

    @staticmethod
    def _normalize_report(report: Dict[str, Any]) -> Dict[str, Any]:
        """Convert v2's report dict (may contain Furniture objects) to JSON-safe."""
        if not isinstance(report, dict):
            return {"raw": str(report)}
        out = {}
        for k, v in report.items():
            if isinstance(v, (int, float, str, bool)) or v is None:
                out[k] = v
            elif isinstance(v, list):
                out[k] = [
                    item if isinstance(item, (int, float, str, bool, dict)) else str(item)
                    for item in v
                ]
            elif isinstance(v, dict):
                out[k] = {
                    kk: (vv if isinstance(vv, (int, float, str, bool, list, dict)) else str(vv))
                    for kk, vv in v.items()
                }
            else:
                out[k] = str(v)
        return out
