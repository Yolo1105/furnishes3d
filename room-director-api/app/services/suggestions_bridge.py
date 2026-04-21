"""
Suggestions bridge — powers the "improve this layout" feature.

Wraps v2's ImprovementLadder (from main_v2/suggestions/) to produce
step-by-step improvement paths. Given a current layout, generates up to
N ordered improvement steps, each describing:
  - Which furniture to change
  - What change (move, rotate, swap)
  - Effort level (trivial / easy / moderate / hard)
  - Score after applying this step
  - Cumulative improvement from baseline

Uses the same Furniture adapter pattern as layout_quality_bridge.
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
        from suggestions.improvement_ladder import ImprovementLadder  # noqa
        from suggestions.step_generator import StepGenerator  # noqa
        _available = True
        log.info("suggestions modules loaded (ImprovementLadder + StepGenerator)")
    except ImportError as e:
        _available = False
        log.warning(f"suggestions unavailable: {e}")
    return _available


class SuggestionsBridge:
    """Serves /design/improve-ladder."""

    def __init__(self):
        self.available = _probe()

    def generate_ladder(
        self,
        scene_dict: Dict[str, Any],
        room_config: Dict[str, Any],
        max_steps: int = 5,
    ) -> Dict[str, Any]:
        """
        Return a list of N improvement steps, ordered by cumulative score.

        Each step contains a structured "changes" list the frontend can
        apply directly (move piece A to (x,y), rotate piece B, etc.)
        plus a human-readable "description" for the UI.
        """
        if not self.available:
            return {"available": False, "steps": []}

        try:
            from suggestions.improvement_ladder import ImprovementLadder
            from core.furniture import Furniture
        except ImportError as e:
            return {"available": False, "error": str(e), "steps": []}

        # Build v2 Furniture list from scene pieces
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
                log.warning(f"generate_ladder: skipped piece {p.get('id')}: {e}")

        if not layout:
            return {"available": True, "steps": [], "notes": ["Empty scene"]}

        try:
            ladder = ImprovementLadder(room_config)
            steps = ladder.generate_ladder(layout, max_steps=max_steps)
        except Exception as e:
            log.warning(f"generate_ladder failed: {e}")
            return {"available": False, "error": str(e), "steps": []}

        # Convert v2's ImprovementStep objects to JSON-friendly dicts
        out_steps: List[Dict[str, Any]] = []
        for s in steps or []:
            changes_list = []
            for ch in (s.changes or []):
                # Normalize change dict for the frontend
                c = {
                    "piece_id": ch.get("furniture_id") or ch.get("item_id") or ch.get("id"),
                    "action": ch.get("action", "move"),
                    "new_position": ch.get("new_position"),
                    "new_rotation": ch.get("new_rotation"),
                    "reason": ch.get("reason", ""),
                }
                # Drop Nones for a cleaner response
                changes_list.append({k: v for k, v in c.items() if v is not None})

            effort = s.cumulative_effort
            effort_str = (
                effort.value if hasattr(effort, "value") else str(effort)
            ).lower()

            out_steps.append({
                "step_number": s.step_number,
                "effort": effort_str,
                "score_after": round(float(s.score_after), 2),
                "improvement": round(float(s.improvement_from_baseline), 2),
                "changes": changes_list,
                "description": self._describe_step(s, changes_list),
            })

        return {"available": True, "steps": out_steps}

    @staticmethod
    def _describe_step(step, changes: List[Dict[str, Any]]) -> str:
        """Build a one-line human-readable description."""
        n = len(changes)
        if n == 0:
            return f"Step {step.step_number}: no changes"
        if n == 1:
            ch = changes[0]
            act = ch.get("action", "adjust")
            pid = ch.get("piece_id", "piece")
            return f"{act.capitalize()} {pid}"
        return f"{n} changes to improve layout"
