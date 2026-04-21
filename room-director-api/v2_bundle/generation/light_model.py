"""
Light Model - Models natural light distribution from windows.

Phase 5: Creates light quality maps and scores positions by light access.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass
import numpy as np
import math


@dataclass
class LightSource:
    """Represents a light source (window)"""
    position: Tuple[float, float]  # Center position
    size: Tuple[float, float]  # Width, height
    orientation: str  # "north", "south", "east", "west"
    importance: float  # 0.0 to 1.0


class LightModel:
    """Models natural light distribution in a room"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize with room configuration"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 10)
        self.windows = room_config.get("windows", [])
        self.light_sources: List[LightSource] = []
        self.light_map: Optional[np.ndarray] = None
        self._initialize_light_sources()
        self._generate_light_map()
    
    def _initialize_light_sources(self):
        """Initialize light sources from windows"""
        for window in self.windows:
            if isinstance(window, (list, tuple)) and len(window) >= 2:
                if len(window) >= 4:
                    wx, wy, ww, wh = window[0], window[1], window[2], window[3]
                    center = (wx + ww / 2, wy + wh / 2)
                    size = (ww, wh)
                else:
                    center = (window[0], window[1])
                    size = (1.0, 1.0)  # Default window size
                
                # Determine orientation
                orientation = self._determine_orientation(center)
                
                # Calculate importance based on size
                area = size[0] * size[1]
                importance = min(area / 4.0, 1.0)  # Normalize to 0-1
                
                self.light_sources.append(LightSource(
                    position=center,
                    size=size,
                    orientation=orientation,
                    importance=importance
                ))
    
    def _determine_orientation(self, position: Tuple[float, float]) -> str:
        """Determine window orientation based on position"""
        x, y = position
        margin = 0.5
        
        if x < margin:
            return "west"
        elif x > self.room_w - margin:
            return "east"
        elif y < margin:
            return "south"
        elif y > self.room_h - margin:
            return "north"
        else:
            # Default based on room dimensions
            if self.room_w > self.room_h:
                return "north"  # Assume longer wall is north
            else:
                return "east"
    
    def _generate_light_map(self, resolution: float = 0.2):
        """
        Generate a light quality map using ray-casting from windows.
        
        Args:
            resolution: Grid resolution in meters
        """
        # Create grid
        nx = int(self.room_w / resolution)
        ny = int(self.room_h / resolution)
        light_map = np.zeros((ny, nx))
        
        for light_source in self.light_sources:
            # Cast rays from window
            num_rays = 20
            window_w, window_h = light_source.size
            
            for i in range(num_rays):
                # Sample point on window
                if window_w > window_h:
                    # Horizontal window
                    x_offset = (i / num_rays - 0.5) * window_w
                    y_offset = 0
                else:
                    # Vertical window
                    x_offset = 0
                    y_offset = (i / num_rays - 0.5) * window_h
                
                ray_start_x = light_source.position[0] + x_offset
                ray_start_y = light_source.position[1] + y_offset
                
                # Cast ray into room
                for angle in np.linspace(-45, 45, 9):  # 45-degree spread
                    angle_rad = math.radians(angle)
                    
                    # Determine ray direction based on window orientation
                    if light_source.orientation == "north":
                        dx = math.sin(angle_rad)
                        dy = -1.0  # Into room
                    elif light_source.orientation == "south":
                        dx = math.sin(angle_rad)
                        dy = 1.0
                    elif light_source.orientation == "east":
                        dx = 1.0
                        dy = math.sin(angle_rad)
                    else:  # west
                        dx = -1.0
                        dy = math.sin(angle_rad)
                    
                    # Trace ray
                    max_distance = max(self.room_w, self.room_h) * 1.5
                    step_size = resolution * 0.5
                    steps = int(max_distance / step_size)
                    
                    for step in range(steps):
                        x = ray_start_x + step * step_size * dx
                        y = ray_start_y + step * step_size * dy
                        
                        # Check bounds
                        if x < 0 or x >= self.room_w or y < 0 or y >= self.room_h:
                            break
                        
                        # Calculate light intensity (decreases with distance)
                        distance = step * step_size
                        intensity = light_source.importance * math.exp(-distance / 3.0)  # Exponential decay
                        
                        # Add to light map
                        grid_x = int(x / resolution)
                        grid_y = int(y / resolution)
                        
                        if 0 <= grid_x < nx and 0 <= grid_y < ny:
                            light_map[grid_y, grid_x] += intensity
        
        # Normalize light map
        if light_map.max() > 0:
            light_map = light_map / light_map.max()
        
        self.light_map = light_map
        self.light_resolution = resolution
    
    def get_light_quality(self, x: float, y: float) -> float:
        """
        Get light quality at a specific position.
        
        Returns:
            Light quality score from 0.0 (dark) to 1.0 (bright)
        """
        if self.light_map is None:
            return 0.5  # Default neutral
        
        # Convert position to grid coordinates
        grid_x = int(x / self.light_resolution)
        grid_y = int(y / self.light_resolution)
        
        nx = self.light_map.shape[1]
        ny = self.light_map.shape[0]
        
        if 0 <= grid_x < nx and 0 <= grid_y < ny:
            return float(self.light_map[grid_y, grid_x])
        
        return 0.0
    
    def score_position_for_light(
        self,
        x: float,
        y: float,
        width: float,
        height: float,
        furniture_type: str
    ) -> float:
        """
        Score a position based on light quality for furniture type.
        
        Some furniture benefits from light (desk, reading chair),
        others should avoid blocking light (tall furniture).
        """
        # Get light quality at furniture center
        center_x = x + width / 2
        center_y = y + height / 2
        light_quality = self.get_light_quality(center_x, center_y)
        
        # Furniture types that benefit from light
        light_loving = ['desk', 'table', 'chair', 'reading_chair', 'armchair']
        
        # Furniture types that should avoid blocking light
        light_blocking = ['wardrobe', 'bookshelf', 'cabinet']
        
        if furniture_type in light_loving:
            # Higher light quality = better score
            return light_quality
        
        elif furniture_type in light_blocking:
            # Lower light quality = better (don't block windows)
            return 1.0 - light_quality
        
        else:
            # Neutral
            return 0.5
    
    def check_blocks_light(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_width: float,
        furniture_height: float,
        furniture_type: str
    ) -> Tuple[bool, float]:
        """
        Check if furniture blocks light from windows.
        
        Returns:
            (blocks_light, blocking_score)
        """
        # Only check tall furniture
        if furniture_type not in ['wardrobe', 'bookshelf', 'cabinet']:
            return False, 0.0
        
        # Check if furniture is between windows and room center
        room_center = (self.room_w / 2, self.room_h / 2)
        furniture_center = (furniture_x + furniture_width / 2, furniture_y + furniture_height / 2)
        
        blocking_score = 0.0
        
        for light_source in self.light_sources:
            # Check if furniture is in path from window to room center
            window_pos = light_source.position
            room_center_pos = room_center
            
            # Simple line-of-sight check
            # Check if furniture center is close to line from window to room center
            dx = room_center_pos[0] - window_pos[0]
            dy = room_center_pos[1] - window_pos[1]
            distance = math.sqrt(dx**2 + dy**2)
            
            if distance < 0.1:
                continue
            
            # Calculate distance from furniture to line
            # Line equation: (y - y1) = m * (x - x1)
            if abs(dx) > 0.01:
                m = dy / dx
                # Distance from point to line
                dist_to_line = abs(
                    (m * furniture_center[0] - furniture_center[1] + window_pos[1] - m * window_pos[0]) /
                    math.sqrt(m**2 + 1)
                )
            else:
                dist_to_line = abs(furniture_center[0] - window_pos[0])
            
            # If furniture is close to line and between window and center
            if dist_to_line < 1.0:  # Within 1m of light path
                # Check if it's between window and center
                dot_product = (
                    (furniture_center[0] - window_pos[0]) * dx +
                    (furniture_center[1] - window_pos[1]) * dy
                )
                
                if 0 < dot_product < distance**2:
                    # Furniture is blocking
                    blocking_score += light_source.importance * (1.0 - dist_to_line)
        
        blocks_light = blocking_score > 0.3
        return blocks_light, blocking_score


def example_usage():
    """Example of light modeling"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1], [8, 7, 1.5, 1]]
    }
    
    light_model = LightModel(room_config)
    
    # Check light quality at desk position
    light_quality = light_model.get_light_quality(3.0, 2.0)
    print(f"Light quality at (3.0, 2.0): {light_quality:.2f}")
    
    # Score desk position
    score = light_model.score_position_for_light(3.0, 2.0, 1.2, 0.6, "desk")
    print(f"Desk light score: {score:.2f}")


if __name__ == "__main__":
    example_usage()





