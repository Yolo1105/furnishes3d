"""
Shim for generation.collision.buffer_check.CollisionChecker.

Master's strategies construct `CollisionChecker(layout, room)` and call
`.is_valid_position(furniture)`. The real module was never written.
This thin class wraps the existing module-level functions in
collision_checker.py (check_overlap / check_within_room / check_clearance)
to provide the OO interface.
"""

from typing import Any, List

from generation.collision.collision_checker import (
    check_clearance,
    check_overlap,
    check_within_room,
)


class CollisionChecker:
    """OO wrapper for v2's module-level collision functions."""

    def __init__(self, layout: List[Any], room: Any):
        self.layout = layout
        self.room = room

    def is_valid_position(self, furniture: Any) -> bool:
        """True if furniture fits the room and doesn't overlap existing items."""
        try:
            if not check_within_room(furniture, self.room):
                return False
            for other in self.layout:
                if other is furniture:
                    continue
                if check_overlap(furniture, other):
                    return False
            if not check_clearance(furniture, self.layout):
                return False
            return True
        except Exception:
            return False

    def overlaps_any(self, furniture: Any) -> bool:
        for other in self.layout:
            if other is furniture:
                continue
            if check_overlap(furniture, other):
                return True
        return False
