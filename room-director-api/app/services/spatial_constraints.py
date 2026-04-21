"""
Spatial constraint primitives — bounding-box computations for 8 spatial
relations between two objects.

Clean-room implementation of a well-known geometric pattern. Each function
takes two objects (A and B) with the shape:

    {
        "new_object_id": str,
        "size_in_meters": {"length": float, "width": float, "height": float},
        "position": {"x": float, "y": float, "z": float},
        "rotation": {"z_angle": float},  # 0/90/180/270
    }

Plus `is_adjacent` (whether A must touch B), `is_on_floor` (whether A rests
on the floor instead of on B), and `room_dimensions` ({x, y, z}).

Each function returns a dict with valid position ranges for object A:

    {
        "x_min": float, "x_max": float,
        "y_min": float, "y_max": float,
        "z_min": float, "z_max": float,
    }

These ranges are consumed by the downstream layout solver as valid placement
windows — any (x, y, z) inside the ranges satisfies the constraint.

Reference inspiration: I-Design (Celen et al., 2024), project page
https://atcelen.github.io/I-Design/. This module is a clean-room reimpl
following the same function signatures and geometric approach.

Coordinate convention:
  - x = room length (east-west)
  - y = room width  (north-south)
  - z = height
  - Object position is at center of bounding box
  - `size_in_meters.length` is along X when rotation=0, along Y when rotation=90/270

Walls are special "objects" with ids "north_wall", "south_wall", "east_wall",
"west_wall", and "ceiling", "floor", "middle of the room". Constraints adapt
when B is one of these.
"""

from copy import copy
from typing import Any, Dict


# ======================================================================
# Helpers
# ======================================================================

WALL_IDS = {"north_wall", "south_wall", "east_wall", "west_wall"}


def _rotated_size(obj: Dict[str, Any]) -> Dict[str, float]:
    """Get object's footprint after applying its z_angle rotation.
    90°/270° swap length and width.
    """
    size = copy(obj["size_in_meters"])
    angle = obj["rotation"]["z_angle"]
    if angle in (90.0, 270.0):
        size["length"], size["width"] = size["width"], size["length"]
    return size


# ======================================================================
# 8 spatial constraint primitives
# ======================================================================


def get_on_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """
    A is ON B (stacked on top). E.g. lamp on table.

    Special cases for B:
      - ceiling: A hangs from ceiling
      - middle of the room: A floats at mid-height
      - wall: A is mounted on wall at some height
    """
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]
    b_id = obj_B["new_object_id"]

    if b_id == "ceiling":
        z_center = pos_B["z"] - size_B["height"] / 2 - size_A["height"] / 2
        x_min = pos_B["x"] - size_B["length"] / 2 + size_A["length"] / 2
        x_max = pos_B["x"] + size_B["length"] / 2 - size_A["length"] / 2
        y_min = pos_B["y"] - size_B["width"] / 2 + size_A["width"] / 2
        y_max = pos_B["y"] + size_B["width"] / 2 - size_A["width"] / 2
    elif b_id in WALL_IDS:
        # A is wall-mounted. z is the mount height (user can set via is_on_floor).
        z_center = size_A["height"] / 2 if is_on_floor else pos_B["z"]
        x_min = pos_B["x"] - size_B["length"] / 2 + size_A["length"] / 2
        x_max = pos_B["x"] + size_B["length"] / 2 - size_A["length"] / 2
        y_min = pos_B["y"] - size_B["width"] / 2 + size_A["width"] / 2
        y_max = pos_B["y"] + size_B["width"] / 2 - size_A["width"] / 2
    elif b_id == "middle of the room":
        z_center = pos_B["z"] + size_B["height"] / 2 + size_A["height"] / 2
        x_min = pos_B["x"] - size_B["length"] / 2 + size_A["length"] / 2
        x_max = pos_B["x"] + size_B["length"] / 2 - size_A["length"] / 2
        y_min = pos_B["y"] - size_B["width"] / 2 + size_A["width"] / 2
        y_max = pos_B["y"] + size_B["width"] / 2 - size_A["width"] / 2
    else:
        # Normal furniture: A sits on top of B's surface
        z_surface = pos_B["z"] + size_B["height"] / 2
        z_center = z_surface + size_A["height"] / 2 if not is_on_floor else size_A["height"] / 2
        x_min = pos_B["x"] - size_B["length"] / 2 + size_A["length"] / 2
        x_max = pos_B["x"] + size_B["length"] / 2 - size_A["length"] / 2
        y_min = pos_B["y"] - size_B["width"] / 2 + size_A["width"] / 2
        y_max = pos_B["y"] + size_B["width"] / 2 - size_A["width"] / 2

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_center, "z_max": z_center,
    }


def get_under_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is UNDER B (B is stacked on A). Inverse of on_constraint."""
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]

    z_center = size_A["height"] / 2 if is_on_floor else pos_B["z"] - size_B["height"] / 2 - size_A["height"] / 2
    x_min = pos_B["x"] - size_A["length"] / 2 + size_B["length"] / 2 if is_adjacent else pos_B["x"] - size_A["length"] / 2
    x_max = pos_B["x"] + size_A["length"] / 2 - size_B["length"] / 2 if is_adjacent else pos_B["x"] + size_A["length"] / 2
    y_min = pos_B["y"] - size_A["width"] / 2 + size_B["width"] / 2 if is_adjacent else pos_B["y"] - size_A["width"] / 2
    y_max = pos_B["y"] + size_A["width"] / 2 - size_B["width"] / 2 if is_adjacent else pos_B["y"] + size_A["width"] / 2

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_center, "z_max": z_center,
    }


def get_left_of_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is to the LEFT of B (lower x). If is_adjacent, they touch."""
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]

    if is_adjacent:
        x_center = pos_B["x"] - size_B["length"] / 2 - size_A["length"] / 2
        x_min, x_max = x_center, x_center
    else:
        x_min = size_A["length"] / 2
        x_max = pos_B["x"] - size_B["length"] / 2 - size_A["length"] / 2

    y_min = pos_B["y"] - size_B["width"] / 2
    y_max = pos_B["y"] + size_B["width"] / 2
    z_center = size_A["height"] / 2 if is_on_floor else pos_B["z"]

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_center, "z_max": z_center,
    }


def get_right_of_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is to the RIGHT of B (higher x)."""
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]
    room_x = room_dimensions["x"]

    if is_adjacent:
        x_center = pos_B["x"] + size_B["length"] / 2 + size_A["length"] / 2
        x_min, x_max = x_center, x_center
    else:
        x_min = pos_B["x"] + size_B["length"] / 2 + size_A["length"] / 2
        x_max = room_x - size_A["length"] / 2

    y_min = pos_B["y"] - size_B["width"] / 2
    y_max = pos_B["y"] + size_B["width"] / 2
    z_center = size_A["height"] / 2 if is_on_floor else pos_B["z"]

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_center, "z_max": z_center,
    }


def get_in_front_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is IN FRONT OF B (lower y). E.g. chair in front of desk."""
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]

    x_min = pos_B["x"] - size_B["length"] / 2
    x_max = pos_B["x"] + size_B["length"] / 2
    if is_adjacent:
        y_center = pos_B["y"] - size_B["width"] / 2 - size_A["width"] / 2
        y_min, y_max = y_center, y_center
    else:
        y_min = size_A["width"] / 2
        y_max = pos_B["y"] - size_B["width"] / 2 - size_A["width"] / 2
    z_center = size_A["height"] / 2 if is_on_floor else pos_B["z"]

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_center, "z_max": z_center,
    }


def get_behind_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is BEHIND B (higher y)."""
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]
    room_y = room_dimensions["y"]

    x_min = pos_B["x"] - size_B["length"] / 2
    x_max = pos_B["x"] + size_B["length"] / 2
    if is_adjacent:
        y_center = pos_B["y"] + size_B["width"] / 2 + size_A["width"] / 2
        y_min, y_max = y_center, y_center
    else:
        y_min = pos_B["y"] + size_B["width"] / 2 + size_A["width"] / 2
        y_max = room_y - size_A["width"] / 2
    z_center = size_A["height"] / 2 if is_on_floor else pos_B["z"]

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_center, "z_max": z_center,
    }


def get_above_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is ABOVE B with gap (different from ON). E.g. shelf above desk."""
    size_A = _rotated_size(obj_A)
    size_B = _rotated_size(obj_B)
    pos_B = obj_B["position"]
    room_z = room_dimensions["z"]

    x_min = pos_B["x"] - size_B["length"] / 2 + size_A["length"] / 2
    x_max = pos_B["x"] + size_B["length"] / 2 - size_A["length"] / 2
    y_min = pos_B["y"] - size_B["width"] / 2 + size_A["width"] / 2
    y_max = pos_B["y"] + size_B["width"] / 2 - size_A["width"] / 2
    z_min = pos_B["z"] + size_B["height"] / 2 + size_A["height"] / 2
    z_max = room_z - size_A["height"] / 2

    return {
        "x_min": x_min, "x_max": x_max,
        "y_min": y_min, "y_max": y_max,
        "z_min": z_min, "z_max": z_max,
    }


def get_in_corner_constraint(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions):
    """A is placed in the corner formed between two walls (obj_B identifies which corner).

    Special B ids:
      'north_east_corner', 'north_west_corner', 'south_east_corner', 'south_west_corner'
    """
    size_A = _rotated_size(obj_A)
    room_x = room_dimensions["x"]
    room_y = room_dimensions["y"]
    corner_id = obj_B["new_object_id"]

    if corner_id == "south_west_corner":
        x_center = size_A["length"] / 2
        y_center = size_A["width"] / 2
    elif corner_id == "south_east_corner":
        x_center = room_x - size_A["length"] / 2
        y_center = size_A["width"] / 2
    elif corner_id == "north_west_corner":
        x_center = size_A["length"] / 2
        y_center = room_y - size_A["width"] / 2
    elif corner_id == "north_east_corner":
        x_center = room_x - size_A["length"] / 2
        y_center = room_y - size_A["width"] / 2
    else:
        # Fallback: south_west
        x_center = size_A["length"] / 2
        y_center = size_A["width"] / 2

    z_center = size_A["height"] / 2 if is_on_floor else 0.0

    return {
        "x_min": x_center, "x_max": x_center,
        "y_min": y_center, "y_max": y_center,
        "z_min": z_center, "z_max": z_center,
    }


# ======================================================================
# Registry — lookup by relation name
# ======================================================================

CONSTRAINT_REGISTRY = {
    "on": get_on_constraint,
    "under": get_under_constraint,
    "left_of": get_left_of_constraint,
    "right_of": get_right_of_constraint,
    "in_front_of": get_in_front_constraint,
    "behind": get_behind_constraint,
    "above": get_above_constraint,
    "in_corner": get_in_corner_constraint,
}


def evaluate_constraint(
    relation: str,
    obj_A: Dict[str, Any],
    obj_B: Dict[str, Any],
    is_adjacent: bool = False,
    is_on_floor: bool = True,
    room_dimensions: Dict[str, float] = None,
) -> Dict[str, float]:
    """
    Evaluate a named spatial constraint between obj_A and obj_B.

    Returns a dict of valid position ranges for obj_A. A downstream solver
    samples a point inside the ranges to place obj_A.

    Raises KeyError if relation is not recognized.
    """
    if room_dimensions is None:
        room_dimensions = {"x": 10.0, "y": 10.0, "z": 3.0}
    fn = CONSTRAINT_REGISTRY[relation]
    return fn(obj_A, obj_B, is_adjacent, is_on_floor, room_dimensions)
