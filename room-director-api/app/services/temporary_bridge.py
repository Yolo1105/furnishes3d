"""
Temporary Bridge — reversibility scoring + temporary-session management.

Wraps v2's `temporary/` subsystem:
  - `ReversibilityOptimizer.score_reversibility(old, new)` — how easy is
    it to undo this change? Returns 0–1 where higher = easier to undo.
  - `TemporarySession` — manages "try X temporarily" flows: add or hide
    pieces without committing. Useful for quick experimentation.

Both files exist in v2's `temporary/` dir but aren't imported elsewhere
in v2 — we wire them up here because they're genuine product features
(users asking "how much work to undo this?" or "show me without the
sofa for a second").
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
        from temporary.reversibility_optimizer import ReversibilityOptimizer  # noqa
        from temporary.temporary_session import TemporarySession  # noqa
        _available = True
        log.info("temporary modules loaded (ReversibilityOptimizer + TemporarySession)")
    except ImportError as e:
        _available = False
        log.warning(f"temporary modules unavailable: {e}")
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


class TemporaryBridge:
    """Serves /design/reversibility/score + /design/temporary/* endpoints."""

    def __init__(self):
        self.available = _probe()

    def score_reversibility(
        self,
        old_scene: Dict[str, Any],
        new_scene: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Compare two scenes and score how easy new → old transition is.
        Returns 0.0 (very hard to revert) to 1.0 (trivial).
        """
        if not self.available:
            return {"available": False, "score": None, "error": "temporary unavailable"}
        try:
            from temporary.reversibility_optimizer import ReversibilityOptimizer
            optimizer = ReversibilityOptimizer()
            old_layout = _scene_to_v2_layout(old_scene)
            new_layout = _scene_to_v2_layout(new_scene)
            score = optimizer.score_reversibility(old_layout, new_layout)
            return {
                "available": True,
                "score": float(score),
                "interpretation": _interpret_score(score),
            }
        except Exception as e:
            log.exception("score_reversibility failed")
            return {"available": False, "error": str(e), "score": None}


def _interpret_score(score: float) -> str:
    """Turn a 0-1 reversibility score into human-readable text."""
    if score >= 0.85:
        return "Trivial to undo"
    if score >= 0.65:
        return "Easy to undo"
    if score >= 0.4:
        return "Some effort to undo"
    if score >= 0.15:
        return "Hard to undo"
    return "Very difficult to undo"
