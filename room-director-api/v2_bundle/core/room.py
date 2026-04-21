from shapely.geometry import Polygon
from core.furniture import Furniture
from typing import List, Tuple

def build_polygon_from_shape(shape: str, width: float, height: float) -> Polygon:
    """
    构造不同形状的房间边界
    """
    if shape == "rectangle":
        return Polygon([(0, 0), (width, 0), (width, height), (0, height)])
    elif shape == "L-shape":
        return Polygon([
            (0, 0), (width, 0), (width, height - 4),
            (width - 6, height - 4), (width - 6, height),
            (0, height)
        ])
    elif shape == "U-shape":
        return Polygon([
            (0, 0), (width, 0), (width, height),
            (width - 3, height), (width - 3, 4),
            (3, 4), (3, height), (0, height)
        ])
    else:
        raise ValueError(f"Unsupported room shape: {shape}")

class Room:
    def __init__(self, width: float, height: float, config=None):
        self.width = width
        self.height = height
        self.config = config or {}
        self.furniture: List[Furniture] = []

        shape = self.config.get("shape", "rectangle")
        self.room_polygon = build_polygon_from_shape(shape, width, height)

        self.doors = []
        for d in self.config.get("doors", []):
            x, y, w, h = d
            poly = Polygon([(x, y), (x + w, y), (x + w, y + h), (x, y + h)])
            self.doors.append(((x, y, w, h), poly))

        self.windows = []
        for w in self.config.get("windows", []):
            x, y, ww, wh = w
            poly = Polygon([(x, y), (x + ww, y), (x + ww, y + wh), (x, y + wh)])
            self.windows.append(((x, y, ww, wh), poly))

    def is_within_bounds(self, furniture: Furniture) -> bool:
        return self.room_polygon.contains(furniture.polygon)

    def expand_to_fit(self, min_width: float, min_height: float):
        while min_width > self.width or min_height > self.height:
            self.width += 1
            self.height += 1
            print(f"⚠️ Room expanded to {self.width}x{self.height}")
            shape = self.config.get("shape", "rectangle")
            self.room_polygon = build_polygon_from_shape(shape, self.width, self.height)

    def get_wall_segments(self) -> List[Tuple[Tuple[float, float], Tuple[float, float]]]:
        return list(zip(self.room_polygon.exterior.coords[:-1], self.room_polygon.exterior.coords[1:]))

    def get_bounds(self) -> Tuple[float, float, float, float]:
        return self.room_polygon.bounds

    def render(self, ax, show_labels: bool = True):
        import matplotlib.patches as patches
        from shapely.geometry import box

        x_min, y_min, x_max, y_max = self.get_bounds()
        patch = patches.Polygon(
            list(self.room_polygon.exterior.coords), facecolor='none', edgecolor='black', linewidth=1.5
        )
        ax.add_patch(patch)

        for ((x, y, w, h), _) in self.doors:
            rect = patches.Rectangle((x, y), w, h, facecolor='green')
            ax.add_patch(rect)
            if show_labels:
                ax.text(x + w/2, y + h/2, "Door", ha='center', va='center', color='white', fontsize=6)

        for ((x, y, w, h), _) in self.windows:
            rect = patches.Rectangle((x, y), w, h, facecolor='blue')
            ax.add_patch(rect)
            if show_labels:
                ax.text(x + w/2, y + h/2, "Win", ha='center', va='center', color='white', fontsize=6)

        ax.set_xlim(x_min - 1, x_max + 1)
        ax.set_ylim(y_min - 1, y_max + 1)
        ax.set_aspect('equal')
        ax.set_title("Room Visualization")
