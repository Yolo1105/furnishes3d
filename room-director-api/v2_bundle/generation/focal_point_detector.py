"""
Focal Point Detector - Identifies room focal points for furniture orientation.

Phase 3: Detects windows, TVs, fireplaces, and feature walls that furniture should face.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
from enum import Enum


class FocalPointType(Enum):
    """Types of focal points"""
    WINDOW = "window"
    TV = "tv"
    FIREPLACE = "fireplace"
    FEATURE_WALL = "feature_wall"
    VIEW = "view"  # Window with nice view


@dataclass
class FocalPoint:
    """Represents a focal point in the room"""
    focal_type: FocalPointType
    position: Tuple[float, float]  # Center position
    importance: float  # 0.0 to 1.0
    size: Optional[Tuple[float, float]] = None  # Width, height if applicable
    description: str = ""
    viewing_distance: Optional[float] = None  # Optimal viewing distance (for TV)


class FocalPointDetector:
    """Detects and ranks focal points in a room"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize with room configuration"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 10)
        self.windows = room_config.get("windows", [])
        self.doors = room_config.get("doors", [])
    
    def detect_focal_points(self) -> List[FocalPoint]:
        """
        Detect all focal points in the room.
        
        Returns:
            List of focal points, sorted by importance (highest first)
        """
        focal_points = []
        
        # Detect windows
        for window in self.windows:
            if isinstance(window, (list, tuple)) and len(window) >= 2:
                if len(window) >= 4:
                    wx, wy, ww, wh = window[0], window[1], window[2], window[3]
                    center = (wx + ww / 2, wy + wh / 2)
                    size = (ww, wh)
                else:
                    center = (window[0], window[1])
                    size = (1.0, 1.0)  # Default window size
                
                # Calculate importance based on size and position
                importance = self._calculate_window_importance(center, size)
                
                focal_points.append(FocalPoint(
                    focal_type=FocalPointType.WINDOW,
                    position=center,
                    importance=importance,
                    size=size,
                    description=f"Window at ({center[0]:.1f}, {center[1]:.1f})"
                ))
        
        # Detect TV positions (if specified in room config)
        tv_positions = self.room_config.get("tv_positions", [])
        for tv_pos in tv_positions:
            if isinstance(tv_pos, (list, tuple)) and len(tv_pos) >= 2:
                center = (tv_pos[0], tv_pos[1])
                viewing_distance = tv_pos[2] if len(tv_pos) > 2 else 2.5
                
                focal_points.append(FocalPoint(
                    focal_type=FocalPointType.TV,
                    position=center,
                    importance=0.9,  # High importance for TV
                    viewing_distance=viewing_distance,
                    description=f"TV at ({center[0]:.1f}, {center[1]:.1f})"
                ))
        
        # Detect fireplaces (if specified)
        fireplaces = self.room_config.get("fireplaces", [])
        for fireplace in fireplaces:
            if isinstance(fireplace, (list, tuple)) and len(fireplace) >= 2:
                center = (fireplace[0], fireplace[1])
                
                focal_points.append(FocalPoint(
                    focal_type=FocalPointType.FIREPLACE,
                    position=center,
                    importance=0.8,
                    description=f"Fireplace at ({center[0]:.1f}, {center[1]:.1f})"
                ))
        
        # Detect feature walls (longest wall without doors/windows)
        feature_walls = self._detect_feature_walls()
        for wall in feature_walls:
            focal_points.append(wall)
        
        # Sort by importance
        focal_points.sort(key=lambda fp: fp.importance, reverse=True)
        
        return focal_points
    
    def _calculate_window_importance(self, center: Tuple[float, float], size: Tuple[float, float]) -> float:
        """Calculate importance of a window based on size and position"""
        # Base importance from size
        area = size[0] * size[1]
        size_score = min(area / 4.0, 1.0)  # Normalize to 0-1
        
        # Position score (windows on longer walls are more important)
        wall_length = self._get_wall_length_at_position(center)
        position_score = min(wall_length / max(self.room_w, self.room_h), 1.0)
        
        # Combine scores
        importance = 0.6 * size_score + 0.4 * position_score
        
        return min(importance, 1.0)
    
    def _get_wall_length_at_position(self, position: Tuple[float, float]) -> float:
        """Get the length of the wall at a given position"""
        x, y = position
        
        # Determine which wall this position is on
        margin = 0.5
        if x < margin:  # Left wall
            return self.room_h
        elif x > self.room_w - margin:  # Right wall
            return self.room_h
        elif y < margin:  # Bottom wall
            return self.room_w
        elif y > self.room_h - margin:  # Top wall
            return self.room_w
        
        return max(self.room_w, self.room_h)
    
    def _detect_feature_walls(self) -> List[FocalPoint]:
        """Detect feature walls (longest walls without major openings)"""
        feature_walls = []
        
        # Calculate wall lengths
        walls = [
            ("left", 0, self.room_h),
            ("right", self.room_w, self.room_h),
            ("bottom", self.room_w, 0),
            ("top", self.room_w, self.room_h)
        ]
        
        for wall_name, length, _ in walls:
            # Check if wall has major openings
            has_major_opening = False
            
            # Check windows
            for window in self.windows:
                if isinstance(window, (list, tuple)) and len(window) >= 2:
                    wx, wy = window[0], window[1]
                    if self._is_on_wall(wx, wy, wall_name):
                        has_major_opening = True
                        break
            
            # Check doors
            if not has_major_opening:
                for door in self.doors:
                    if isinstance(door, (list, tuple)) and len(door) >= 2:
                        dx, dy = door[0], door[1]
                        if self._is_on_wall(dx, dy, wall_name):
                            has_major_opening = True
                            break
            
            if not has_major_opening and length > 3.0:  # Only significant walls
                # Calculate center position of wall
                if wall_name == "left":
                    center = (0, self.room_h / 2)
                elif wall_name == "right":
                    center = (self.room_w, self.room_h / 2)
                elif wall_name == "bottom":
                    center = (self.room_w / 2, 0)
                else:  # top
                    center = (self.room_w / 2, self.room_h)
                
                feature_walls.append(FocalPoint(
                    focal_type=FocalPointType.FEATURE_WALL,
                    position=center,
                    importance=0.5,  # Lower than windows/TV
                    description=f"Feature wall ({wall_name})"
                ))
        
        return feature_walls
    
    def _is_on_wall(self, x: float, y: float, wall_name: str) -> bool:
        """Check if a position is on a specific wall"""
        margin = 0.5
        if wall_name == "left":
            return x < margin
        elif wall_name == "right":
            return x > self.room_w - margin
        elif wall_name == "bottom":
            return y < margin
        elif wall_name == "top":
            return y > self.room_h - margin
        return False
    
    def get_primary_focal_point(self) -> Optional[FocalPoint]:
        """Get the most important focal point"""
        focal_points = self.detect_focal_points()
        return focal_points[0] if focal_points else None
    
    def get_focal_points_for_furniture(self, furniture_type: str) -> List[FocalPoint]:
        """
        Get relevant focal points for a specific furniture type.
        
        For example:
        - Sofa: TV, fireplace, windows
        - Desk: Windows
        - Bed: Windows (for view)
        """
        all_focal_points = self.detect_focal_points()
        
        if furniture_type in ['sofa', 'chair', 'armchair']:
            # Seating should face TV, fireplace, or windows
            return [fp for fp in all_focal_points if fp.focal_type in 
                   [FocalPointType.TV, FocalPointType.FIREPLACE, FocalPointType.WINDOW]]
        
        elif furniture_type == 'desk':
            # Desks should face windows
            return [fp for fp in all_focal_points if fp.focal_type == FocalPointType.WINDOW]
        
        elif furniture_type == 'bed':
            # Beds can face windows or feature walls
            return [fp for fp in all_focal_points if fp.focal_type in 
                   [FocalPointType.WINDOW, FocalPointType.FEATURE_WALL]]
        
        elif furniture_type == 'tv_stand':
            # TV stand should be on wall opposite seating
            return [fp for fp in all_focal_points if fp.focal_type == FocalPointType.FEATURE_WALL]
        
        # Default: return all
        return all_focal_points


def example_usage():
    """Example of focal point detection"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1], [8, 7, 1.5, 1]],
        "doors": [[0, 0, 1, 2]],
        "tv_positions": [[5, 7.5, 2.5]]
    }
    
    detector = FocalPointDetector(room_config)
    focal_points = detector.detect_focal_points()
    
    print("Detected focal points:")
    for fp in focal_points:
        print(f"  {fp.focal_type.value}: {fp.description}, importance: {fp.importance:.2f}")
    
    primary = detector.get_primary_focal_point()
    if primary:
        print(f"\nPrimary focal point: {primary.description}")


if __name__ == "__main__":
    example_usage()





