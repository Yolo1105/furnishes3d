"""
Versioning bridge — undo/redo/branch support for layout history.

Wraps v2's LayoutVersionManager + BranchManager from master_v2/versioning/.
Provides in-memory per-session layout history so users can:
  - Undo a mistake ("actually I liked the previous layout")
  - Jump to any prior version by ID
  - Branch from a version to explore alternatives
  - Compare two versions side-by-side

Sessions are identified by a session_id (frontend-generated UUID stored in
localStorage). Each session gets its own LayoutVersionManager instance
kept in a process-level dict. In production, swap this for Redis-backed
storage.
"""

import logging
from datetime import datetime
from threading import Lock
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)


_available: Optional[bool] = None


def _probe() -> bool:
    global _available
    if _available is not None:
        return _available
    try:
        from versioning.layout_version_manager import LayoutVersionManager  # noqa
        from versioning.branch_manager import BranchManager  # noqa
        _available = True
        log.info("versioning modules loaded (LayoutVersionManager + BranchManager)")
    except ImportError as e:
        _available = False
        log.warning(f"versioning unavailable: {e}")
    return _available


class VersioningBridge:
    """Per-session layout history wrapper."""

    def __init__(self, max_sessions: int = 200, max_history_per_session: int = 50):
        self.available = _probe()
        self._max_sessions = max_sessions
        self._max_history = max_history_per_session
        self._managers: Dict[str, Any] = {}  # session_id -> LayoutVersionManager
        self._lock = Lock()

    def _get_manager(self, session_id: str):
        """Get or create a LayoutVersionManager for this session."""
        if not self.available:
            return None
        with self._lock:
            mgr = self._managers.get(session_id)
            if mgr is None:
                from versioning.layout_version_manager import LayoutVersionManager
                mgr = LayoutVersionManager(max_history=self._max_history)
                # LRU eviction if we exceed max_sessions
                if len(self._managers) >= self._max_sessions:
                    # Drop oldest (Python 3.7+ dict is insertion-ordered)
                    oldest = next(iter(self._managers))
                    del self._managers[oldest]
                    log.info(f"versioning: evicted session {oldest}")
                self._managers[session_id] = mgr
            return mgr

    # ==================================================================
    # Core operations
    # ==================================================================

    def save_version(
        self,
        session_id: str,
        scene_dict: Dict[str, Any],
        trigger: str = "user_save",
        user_feedback: Optional[str] = None,
        name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Record a new version. Returns the created version's metadata."""
        if not self.available:
            return {"available": False, "error": "Versioning unavailable"}

        mgr = self._get_manager(session_id)
        try:
            from core.furniture import Furniture
        except ImportError:
            return {"available": False, "error": "core.furniture unavailable"}

        # Reconstruct v2 Furniture list from our scene dict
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
                log.warning(f"save_version: could not convert piece {p.get('id')}: {e}")

        # save_version signature: (layout, trigger, constraints=None, user_feedback=None, name=None)
        try:
            v = mgr.save_version(
                layout=layout,
                trigger=trigger,
                constraints=None,
                user_feedback=user_feedback,
                name=name,
            )
            return {
                "available": True,
                "version_id": v.version_id,
                "timestamp": v.timestamp.isoformat() if isinstance(v.timestamp, datetime) else str(v.timestamp),
                "trigger": v.trigger,
                "name": v.name,
                "piece_count": len(layout),
                "can_undo": mgr.can_undo(),
                "can_redo": mgr.can_redo(),
            }
        except Exception as e:
            log.exception("save_version failed")
            return {"available": False, "error": str(e)}

    def undo(self, session_id: str) -> Dict[str, Any]:
        """Move pointer back one version, return that version's scene."""
        if not self.available:
            return {"available": False}
        mgr = self._get_manager(session_id)
        try:
            v = mgr.undo()
            if v is None:
                return {"available": True, "undone": False, "reason": "no prior version"}
            return {
                "available": True,
                "undone": True,
                "version_id": v.version_id,
                "scene": self._version_to_scene(v),
                "can_undo": mgr.can_undo(),
                "can_redo": mgr.can_redo(),
            }
        except Exception as e:
            log.exception("undo failed")
            return {"available": False, "error": str(e)}

    def redo(self, session_id: str) -> Dict[str, Any]:
        """Move pointer forward one version."""
        if not self.available:
            return {"available": False}
        mgr = self._get_manager(session_id)
        try:
            v = mgr.redo()
            if v is None:
                return {"available": True, "redone": False, "reason": "no newer version"}
            return {
                "available": True,
                "redone": True,
                "version_id": v.version_id,
                "scene": self._version_to_scene(v),
                "can_undo": mgr.can_undo(),
                "can_redo": mgr.can_redo(),
            }
        except Exception as e:
            log.exception("redo failed")
            return {"available": False, "error": str(e)}

    def history(self, session_id: str) -> Dict[str, Any]:
        """Return ordered history of versions for this session."""
        if not self.available:
            return {"available": False, "versions": []}
        mgr = self._get_manager(session_id)
        try:
            hist = mgr.get_version_history()
            return {
                "available": True,
                "versions": hist,
                "current_index": mgr.current_version_index,
                "can_undo": mgr.can_undo(),
                "can_redo": mgr.can_redo(),
            }
        except Exception as e:
            log.warning(f"history failed: {e}")
            return {"available": False, "versions": [], "error": str(e)}

    def get_version(self, session_id: str, version_id: int) -> Dict[str, Any]:
        """Fetch a specific historical version by ID."""
        if not self.available:
            return {"available": False}
        mgr = self._get_manager(session_id)
        v = mgr.get_version(version_id)
        if v is None:
            return {"available": True, "found": False}
        return {
            "available": True,
            "found": True,
            "version_id": v.version_id,
            "scene": self._version_to_scene(v),
        }

    # ==================================================================
    # Helpers
    # ==================================================================

    @staticmethod
    def _version_to_scene(version) -> Dict[str, Any]:
        """Convert a LayoutVersion back to our piece-dict shape."""
        pieces = []
        for f in version.layout:
            try:
                length = getattr(f, "width", 1)
                width = getattr(f, "height", 1)
                # Grid-unit conversion defensively
                if length > 5:  # probably grid cells
                    length *= 0.5
                if width > 5:
                    width *= 0.5

                pieces.append({
                    "id": f.id,
                    "category": str(getattr(f, "type", "unknown")).split(".")[-1].lower(),
                    "position": {
                        "x": getattr(f, "x", 0) + length / 2,
                        "y": getattr(f, "y", 0) + width / 2,
                        "z": 0,
                    },
                    "rotation": {"z_angle": getattr(f, "rotation", 0)},
                    "dimensions": {"length": length, "width": width, "height": 0.8},
                    "is_on_floor": True,
                })
            except Exception as e:
                log.warning(f"version_to_scene: skipping piece: {e}")
        return {"pieces": pieces}
