"""
Transitions bridge — multi-purpose rooms + purpose transitions.

Wraps v2's transitions/ subsystem (multi_purpose_support, purpose_templates,
purpose_transition_planner).

Use cases:
  - "This room is a bedroom AND office" → allocate_zones splits the room
  - "Convert this bedroom to a home office" → plan_transition returns
    items_to_keep / items_to_remove / items_to_add

Small-apartment / studio-layout users are the target audience.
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
        from transitions.multi_purpose_support import MultiPurposeSupport  # noqa
        from transitions.purpose_templates import PurposeTemplates  # noqa
        from transitions.purpose_transition_planner import PurposeTransitionPlanner  # noqa
        _available = True
        log.info("transitions modules loaded (MultiPurpose + PurposeTemplates + TransitionPlanner)")
    except ImportError as e:
        _available = False
        log.warning(f"transitions unavailable: {e}")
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
            layout.append(f)
        except Exception:
            continue
    return layout


class TransitionsBridge:
    """Serves /design/multi-purpose/allocate + /design/transition/plan."""

    def __init__(self):
        self.available = _probe()

    def allocate_zones(
        self,
        purposes: List[str],
        room_width: float,
        room_depth: float,
    ) -> Dict[str, Any]:
        """
        Given N room purposes (['bedroom', 'office']), split the room
        into N zones each sized for its purpose. Returns zone dict.
        """
        if not self.available:
            return {"available": False, "zones": {}, "error": "transitions unavailable"}

        try:
            from transitions.multi_purpose_support import MultiPurposeSupport
        except ImportError as e:
            return {"available": False, "error": str(e), "zones": {}}

        room_config = {
            "room_width": float(room_width),
            "room_height": float(room_depth),
        }
        try:
            support = MultiPurposeSupport(room_config)
            zones = support.allocate_zones(purposes, room_width, room_depth)
            return {"available": True, "zones": zones}
        except Exception as e:
            log.exception("allocate_zones failed")
            return {"available": False, "error": str(e), "zones": {}}

    def plan_transition(
        self,
        scene_dict: Dict[str, Any],
        from_purpose: str,
        to_purpose: str,
    ) -> Dict[str, Any]:
        """
        Plan converting current layout from one purpose to another.
        Returns structured keep/remove/add lists.
        """
        if not self.available:
            return {"available": False, "plan": {}, "error": "transitions unavailable"}

        try:
            from transitions.purpose_transition_planner import PurposeTransitionPlanner
        except ImportError as e:
            return {"available": False, "error": str(e), "plan": {}}

        room = scene_dict.get("room") or {}
        room_config = {
            "room_width": float(room.get("width_m", 4.0)),
            "room_height": float(room.get("depth_m", 5.0)),
        }
        try:
            planner = PurposeTransitionPlanner(room_config)
            layout = _scene_to_v2_layout(scene_dict)
            plan = planner.plan_transition(layout, from_purpose, to_purpose)
            # Convert dataclass to dict
            result = {
                "from_purpose": plan.from_purpose,
                "to_purpose": plan.to_purpose,
                "items_to_keep": list(plan.items_to_keep or []),
                "items_to_remove": list(plan.items_to_remove or []),
                "items_to_add": list(plan.items_to_add or []),
            }
            # Dataclass may have extra fields like estimated_effort, score, etc.
            for attr in ["estimated_effort", "score_before", "score_after", "recommendation"]:
                if hasattr(plan, attr):
                    result[attr] = getattr(plan, attr)
            return {"available": True, "plan": result}
        except Exception as e:
            log.exception("plan_transition failed")
            return {"available": False, "error": str(e), "plan": {}}

    def get_purpose_requirements(self, purpose: str) -> Dict[str, Any]:
        """Query what furniture a given purpose requires."""
        if not self.available:
            return {"available": False, "requirements": {}}
        try:
            from transitions.purpose_templates import PurposeTemplates
            templates = PurposeTemplates()
            reqs = templates.get_requirements(purpose)
            return {"available": True, "requirements": reqs}
        except Exception as e:
            return {"available": False, "error": str(e), "requirements": {}}
