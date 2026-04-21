from enum import Enum
from typing import Dict, Tuple

# 📐 房间尺寸与网格单位
ROOM_WIDTH = 10.0
ROOM_HEIGHT = 8.0
GRID_SIZE = 0.5  # 每格 0.5m (deprecated, use GRID_METERS)
GRID_METERS = 0.5  # Grid resolution in meters (standardized)

# 🚪 门默认区域（适用于路径规划等 reward）
DOOR_ZONE = (1.0, 0.0)  # x, y

# ✅ 家具种类
class FurnitureType(str, Enum):
    BED = "bed"
    DESK = "desk"
    WARDROBE = "wardrobe"
    SOFA = "sofa"
    TV = "tv"
    CHAIR = "chair"
    NIGHTSTAND = "nightstand"
    TABLE = "table"
    BOOKSHELF = "bookshelf"
    MODULAR = "modular"  # 可拼接类型（组合）

# ✅ 家具默认规格（单位：米）
FURNITURE_SPECS: Dict[FurnitureType, Tuple[float, float]] = {
    FurnitureType.BED: (2.0, 1.5),
    FurnitureType.DESK: (1.2, 0.6),
    FurnitureType.WARDROBE: (1.8, 0.6),
    FurnitureType.SOFA: (1.8, 0.8),
    FurnitureType.TV: (1.2, 0.3),
    FurnitureType.CHAIR: (0.5, 0.5),
    FurnitureType.NIGHTSTAND: (0.5, 0.5),
    FurnitureType.TABLE: (1.4, 0.8),
    FurnitureType.BOOKSHELF: (0.8, 0.3),
    FurnitureType.MODULAR: (1.0, 1.0),
}

# ✅ 用于 rule_engine.py、layout_state.py 中对齐定义
FURNITURE_TYPES = [ft for ft in FurnitureType]
TYPE_TO_INDEX = {ft: idx for idx, ft in enumerate(FURNITURE_TYPES)}
INDEX_TO_TYPE = {idx: ft for ft, idx in TYPE_TO_INDEX.items()}

# Grid conversion helpers
def meters_to_cells(meters: float) -> int:
    """Convert meters to grid cells"""
    return int(meters / GRID_METERS)

def cells_to_meters(cells: int) -> float:
    """Convert grid cells to meters"""
    return cells * GRID_METERS

# 🎨 可视化颜色（可选）
FURNITURE_COLORS = {
    FurnitureType.BED: "lightblue",
    FurnitureType.DESK: "lightgreen",
    FurnitureType.WARDROBE: "salmon",
    FurnitureType.SOFA: "lightgray",
    FurnitureType.TV: "gold",
    FurnitureType.CHAIR: "plum",
    FurnitureType.NIGHTSTAND: "orange",
    FurnitureType.TABLE: "khaki",
    FurnitureType.BOOKSHELF: "mediumpurple",
    FurnitureType.MODULAR: "skyblue",
}