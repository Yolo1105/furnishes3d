"""
Tests for the absolute-coord walls + openings derivation added in turn 2a.
Verifies that AssembledScene returns walls and openings in a shape that
interior-studio and the Planner can consume directly.
"""
import pytest
from app.models.schemas import (
    AssembledScene,
    AbsoluteOpening,
    PlacedPiece,
    Palette,
    Materials,
    RoomShell,
    Rotation,
    StyleBible,
    WallOpening,
    WallSegment,
    Dimensions,
    Position,
    derive_walls_and_openings,
)


def _simple_style() -> StyleBible:
    return StyleBible(
        name="test",
        palette=Palette(walls="#ffffff", accent="#000000"),
        materials=Materials(),
        mood="neutral",
    )


def test_rect_room_derives_four_walls():
    room = RoomShell(width_m=4.0, depth_m=3.0, height_m=2.7, shape="rectangle")
    walls, openings = derive_walls_and_openings(room)
    assert len(walls) == 4
    assert {w.id for w in walls} == {"wall-north", "wall-south", "wall-east", "wall-west"}
    assert openings == []


def test_rect_room_wall_coords_centered_on_origin():
    room = RoomShell(width_m=4.0, depth_m=3.0, height_m=2.7, shape="rectangle")
    walls, _ = derive_walls_and_openings(room)
    north = next(w for w in walls if w.id == "wall-north")
    assert north.x1 == -2.0 and north.z1 == 1.5
    assert north.x2 == 2.0 and north.z2 == 1.5
    south = next(w for w in walls if w.id == "wall-south")
    assert south.x1 == -2.0 and south.z1 == -1.5


def test_door_on_north_wall_becomes_absolute_opening():
    room = RoomShell(
        width_m=4.0, depth_m=3.0, height_m=2.7, shape="rectangle",
        openings=[WallOpening(wall="north", x_offset=1.0, width=0.9, kind="door")],
    )
    walls, openings = derive_walls_and_openings(room)
    assert len(openings) == 1
    door = openings[0]
    assert door.kind == "door"
    assert door.wallId == "wall-north"
    # North wall starts at x=-2,z=1.5. x_offset=1.0 along the wall means x1 = -1.0.
    assert door.x1 == pytest.approx(-1.0)
    assert door.z1 == pytest.approx(1.5)
    assert door.x2 == pytest.approx(-0.1)  # -1.0 + 0.9 width
    assert door.z2 == pytest.approx(1.5)
    assert door.height == 2.1
    assert door.swing == "left"


def test_window_height_differs_from_door():
    room = RoomShell(
        width_m=4.0, depth_m=3.0, height_m=2.7, shape="rectangle",
        openings=[WallOpening(wall="east", x_offset=0.5, width=1.2, kind="window")],
    )
    _, openings = derive_walls_and_openings(room)
    assert openings[0].kind == "window"
    assert openings[0].height == 1.5
    assert openings[0].swing is None


def test_l_shape_room_returns_empty_walls_for_now():
    room = RoomShell(width_m=5.0, depth_m=5.0, height_m=2.7, shape="L-shape")
    walls, openings = derive_walls_and_openings(room)
    assert walls == [] and openings == []


def test_assembled_scene_auto_populates_walls_openings():
    """The real payoff — AssembledScene constructors populate this automatically."""
    scene = AssembledScene(
        style=_simple_style(),
        room=RoomShell(
            width_m=4.0, depth_m=3.0, height_m=2.7, shape="rectangle",
            openings=[WallOpening(wall="south", x_offset=1.5, width=0.9, kind="door")],
        ),
        pieces=[
            PlacedPiece(
                id="bed_1", category="bed", description="queen bed",
                dimensions=Dimensions(length=2.0, width=1.6, height=0.5),
                position=Position(x=0, y=0, z=0),
                rotation=Rotation(z_angle=0.0), is_on_floor=True,
            ),
        ],
    )
    assert len(scene.walls) == 4
    assert len(scene.openings) == 1
    assert scene.openings[0].kind == "door"


def test_assembled_scene_respects_explicit_walls():
    """If caller passes walls, they win — we don't overwrite."""
    custom_wall = WallSegment(id="custom-1", x1=0, z1=0, x2=5, z2=0)
    scene = AssembledScene(
        style=_simple_style(),
        room=RoomShell(width_m=4.0, depth_m=3.0, height_m=2.7),
        pieces=[],
        walls=[custom_wall],
        openings=[],
    )
    assert scene.walls == [custom_wall]
