from shapely.geometry import Polygon
from shapely.affinity import rotate
from enum import Enum
import uuid
from typing import Optional, List
from core.module_defs import FurnitureModule
from dataclasses import dataclass, field

# Phase 1: Status enums for existing layout support
class FurnitureStatus(Enum):
    """Status of furniture in layout"""
    NEW = "new"  # To be placed
    EXISTING = "existing"  # Currently in room
    LOCKED = "locked"  # Cannot move
    MUST_MOVE = "must_move"  # Must be relocated
    REMOVING = "removing"  # Being removed
    REPLACING = "replacing"  # Being replaced with different item


class Movability(Enum):
    """How movable an item is"""
    FIXED = "fixed"  # Cannot move
    PREFER_STAY = "prefer_stay"  # Prefer to keep in place
    FLEXIBLE = "flexible"  # Can move freely
    MUST_MOVE = "must_move"  # Must be moved


class MoveDifficulty(Enum):
    """Practical difficulty of moving furniture"""
    TRIVIAL = "trivial"  # lamp, small decor
    EASY = "easy"  # chair, side table
    MODERATE = "moderate"  # desk, nightstand
    HARD = "hard"  # bed, sofa
    VERY_HARD = "very_hard"  # wardrobe, built-in


class UserSatisfaction(Enum):
    """User satisfaction with current placement"""
    SATISFIED = "satisfied"
    NEUTRAL = "neutral"
    UNSATISFIED = "unsatisfied"


@dataclass
class Furniture:
    id: str
    x: float
    y: float
    width: float
    height: float
    type: str
    rotation: float = 0
    
    # Phase 1: Status fields for existing layout support
    status: FurnitureStatus = field(default=FurnitureStatus.NEW)
    movability: Movability = field(default=Movability.FLEXIBLE)
    move_difficulty: MoveDifficulty = field(default=MoveDifficulty.MODERATE)
    user_satisfaction: Optional[UserSatisfaction] = field(default=None)
    replacement_target: Optional[dict] = field(default=None)  # For REPLACING status

    def to_dict(self) -> dict:
        """
        Converts the Furniture object to a dictionary, used for saving to JSON.
        """
        result = {
            "id": self.id,
            "type": self.type,
            "x": self.x,
            "y": self.y,
            "width": self.width,
            "height": self.height,
            "rotation": self.rotation,
            "status": self.status.value,
            "movability": self.movability.value,
            "move_difficulty": self.move_difficulty.value
        }
        
        if self.user_satisfaction is not None:
            result["user_satisfaction"] = self.user_satisfaction.value
        
        if self.replacement_target is not None:
            result["replacement_target"] = self.replacement_target
        
        return result
    
    @classmethod
    def from_dict(cls, data: dict) -> 'Furniture':
        """Create Furniture from dictionary, including status fields"""
        furniture = cls(
            id=data["id"],
            x=data["x"],
            y=data["y"],
            width=data["width"],
            height=data["height"],
            type=data["type"],
            rotation=data.get("rotation", 0),
            status=FurnitureStatus(data.get("status", "new")),
            movability=Movability(data.get("movability", "flexible")),
            move_difficulty=MoveDifficulty(data.get("move_difficulty", "moderate"))
        )
        
        if "user_satisfaction" in data:
            furniture.user_satisfaction = UserSatisfaction(data["user_satisfaction"])
        
        if "replacement_target" in data:
            furniture.replacement_target = data["replacement_target"]
        
        return furniture

@dataclass
class FurnitureSpec:
    name: str
    width: float
    height: float
    must_touch_wall: bool = False
    avoid_door_zone: bool = True


class FurnitureType(Enum):
    BED = "bed"
    SOFA = "sofa"
    TABLE = "table"
    CHAIR = "chair"
    WARDROBE = "wardrobe"
    TV_STAND = "tv_stand"
    COFFEE_TABLE = "coffee_table"
    BOOKSHELF = "bookshelf"
    DESK = "desk"
    SHOE_CABINET = "shoe_cabinet"
    NIGHTSTAND = "nightstand"
    DINING_SET = "dining_set"


class FurnitureObject:
    def __init__(self, x: float, y: float, width: float, height: float,
                 f_type: FurnitureType, rotation: float = 0, modules: Optional[List[FurnitureModule]] = None):
        self.id = str(uuid.uuid4())
        self.x = x
        self.y = y
        self.width = width
        self.height = height
        self.type = f_type
        self.rotation = rotation
        self.modules = modules or []
        self._base_polygon = self._create_polygon()
        self.clearance = self._get_default_clearance()
        self.must_near = []

    def _create_polygon(self) -> Polygon:
        return Polygon([
            (self.x, self.y),
            (self.x + self.width, self.y),
            (self.x + self.width, self.y + self.height),
            (self.x, self.y + self.height)
        ])

    def _get_default_clearance(self) -> float:
        clearance_rules = {
            FurnitureType.BED: 1.5,
            FurnitureType.SOFA: 1.0,
            FurnitureType.WARDROBE: 0.8,
            FurnitureType.TV_STAND: 1.2,
            FurnitureType.DESK: 0.7,
            FurnitureType.CHAIR: 0.5
        }
        return clearance_rules.get(self.type, 0.5)

    def get_buffered_polygon(self) -> Polygon:
        return self.polygon.buffer(self.clearance)

    @property
    def polygon(self) -> Polygon:
        center = (self.x + self.width / 2, self.y + self.height / 2)
        return rotate(self._base_polygon, self.rotation, origin=center)

    def move_by(self, dx: float, dy: float):
        self.x += dx
        self.y += dy
        self._base_polygon = self._create_polygon()

    def set_position(self, new_x: float, new_y: float):
        self.x = new_x
        self.y = new_y
        self._base_polygon = self._create_polygon()

    def rotate(self, angle: float):
        self.rotation = angle % 360


# 可选：以下是带规则的子类（用于 must_near）
class Bed(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.WARDROBE]

class Sofa(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.COFFEE_TABLE]

class Table(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.CHAIR]

class Chair(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.DESK]

class Wardrobe(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.BED]

class TvStand(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.SOFA]

class CoffeeTable(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.SOFA]

class Bookshelf(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = []

class Desk(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = [FurnitureType.CHAIR]

class ShoeCabinet(FurnitureObject):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.must_near = []
