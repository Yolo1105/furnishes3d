"""
Spatial Resolver - Enhanced spatial language resolution with room context awareness.

Phase 4: Resolves vague spatial descriptions using room geometry, windows, doors,
and existing furniture positions.
"""

import math
from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture
from core.room import Room
from nlp.context_manager import ContextManager


class SpatialResolver:
    """Resolves vague spatial language using room context"""
    
    def __init__(self, context_manager: ContextManager, room_config: Dict[str, Any]):
        """Initialize with context and room configuration"""
        self.context = context_manager
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 10)
        self.windows = room_config.get("windows", [])
        self.doors = room_config.get("doors", [])
        self.zones = room_config.get("zones", [])
    
    def resolve_corner(
        self,
        text: str,
        furniture_type: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Resolve corner references with intelligent defaults.
        
        Examples:
        - "in the corner" → infer from context or ask
        - "top-left corner" → specific corner
        - "the corner near the window" → corner closest to window
        """
        text = text.lower()
        
        # Specific corner mentioned
        if 'top' in text or 'north' in text:
            if 'left' in text or 'west' in text:
                return self._get_corner_coords('top-left')
            elif 'right' in text or 'east' in text:
                return self._get_corner_coords('top-right')
        elif 'bottom' in text or 'south' in text:
            if 'left' in text or 'west' in text:
                return self._get_corner_coords('bottom-left')
            elif 'right' in text or 'east' in text:
                return self._get_corner_coords('bottom-right')
        
        # Context-based inference
        if 'window' in text:
            return self._find_corner_near_window()
        
        if 'door' in text:
            return self._find_corner_away_from_door()
        
        # Furniture-based inference
        if furniture_type:
            preferred = self._infer_corner_for_furniture(furniture_type)
            if preferred:
                return preferred
        
        # Default: use most common corner for furniture type
        return {
            'preferred_position': 'corner',
            'needs_clarification': 'Which corner? (top-left, top-right, bottom-left, bottom-right)',
            'suggestions': self._get_corner_suggestions(furniture_type)
        }
    
    def resolve_wall(
        self,
        text: str,
        furniture_type: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Resolve wall references using room context.
        
        Examples:
        - "against the wall" → infer best wall
        - "the wall with the window" → wall containing window
        - "the longest wall" → calculate longest wall
        - "the other wall" → opposite from current reference
        """
        text = text.lower()
        
        # Specific wall mentioned
        if 'left' in text or 'west' in text:
            return {'preferred_wall': 'left', 'coordinates': self._get_wall_coords('left')}
        elif 'right' in text or 'east' in text:
            return {'preferred_wall': 'right', 'coordinates': self._get_wall_coords('right')}
        elif 'top' in text or 'north' in text:
            return {'preferred_wall': 'top', 'coordinates': self._get_wall_coords('top')}
        elif 'bottom' in text or 'south' in text:
            return {'preferred_wall': 'bottom', 'coordinates': self._get_wall_coords('bottom')}
        
        # Context-based
        if 'window' in text:
            return self._find_wall_with_window()
        
        if 'door' in text:
            return self._find_wall_with_door()
        
        if 'longest' in text or 'long' in text:
            return self._find_longest_wall()
        
        if 'other' in text or 'opposite' in text:
            return self._find_opposite_wall()
        
        # Furniture-based inference
        if furniture_type:
            preferred = self._infer_wall_for_furniture(furniture_type)
            if preferred:
                return preferred
        
        # Default: longest wall
        return self._find_longest_wall()
    
    def resolve_near_window(
        self,
        text: str,
        furniture_type: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Resolve "near window" with specific window selection and distance.
        
        Examples:
        - "near the window" → find closest window
        - "near the window on the left" → specific window
        """
        if not self.windows:
            return {
                'near_window': True,
                'message': 'No windows in room configuration'
            }
        
        # Find specific window if mentioned
        if 'left' in text or 'west' in text:
            window = self._find_leftmost_window()
        elif 'right' in text or 'east' in text:
            window = self._find_rightmost_window()
        elif 'top' in text or 'north' in text:
            window = self._find_topmost_window()
        elif 'bottom' in text or 'south' in text:
            window = self._find_bottommost_window()
        else:
            # Default: closest to door or center
            window = self._find_primary_window()
        
        if window:
            return {
                'near_window': True,
                'window': window,
                'preferred_distance': self._calculate_near_distance(furniture_type),
                'coordinates': self._calculate_near_window_position(window, furniture_type)
            }
        
        return {'near_window': True}
    
    def resolve_distance(
        self,
        text: str,
        reference_point: Optional[Tuple[float, float]] = None
    ) -> Dict[str, Any]:
        """
        Resolve vague distance terms.
        
        Examples:
        - "not too close" → min_distance: 1.5m
        - "right next to" → max_distance: 0.3m
        - "somewhere in between" → distance range
        """
        text = text.lower()
        
        distance_mappings = {
            'right next to': {'min': 0.0, 'max': 0.3},
            'next to': {'min': 0.0, 'max': 0.5},
            'close to': {'min': 0.0, 'max': 1.0},
            'near': {'min': 0.0, 'max': 2.0},
            'not too close': {'min': 1.5, 'max': None},
            'far from': {'min': 2.0, 'max': None},
            'somewhere in between': {'min': 1.0, 'max': 3.0},
            'a bit away': {'min': 0.5, 'max': 1.5},
        }
        
        for phrase, distance in distance_mappings.items():
            if phrase in text:
                return distance
        
        # Default moderate distance
        return {'min': 0.5, 'max': 2.0}
    
    def resolve_center(
        self,
        text: str
    ) -> Dict[str, Any]:
        """
        Resolve "center" references.
        
        Examples:
        - "in the center" → room center
        - "centered on the wall" → center of specified wall
        """
        text = text.lower()
        
        if 'wall' in text:
            if 'left' in text or 'west' in text:
                return {'centered_on': 'left_wall', 'x': 0, 'y': self.room_h / 2}
            elif 'right' in text or 'east' in text:
                return {'centered_on': 'right_wall', 'x': self.room_w, 'y': self.room_h / 2}
            elif 'top' in text or 'north' in text:
                return {'centered_on': 'top_wall', 'x': self.room_w / 2, 'y': self.room_h}
            elif 'bottom' in text or 'south' in text:
                return {'centered_on': 'bottom_wall', 'x': self.room_w / 2, 'y': 0}
        
        # Default: room center
        return {
            'centered_in_room': True,
            'x': self.room_w / 2,
            'y': self.room_h / 2
        }
    
    # Helper methods
    
    def _get_corner_coords(self, corner: str) -> Dict[str, Any]:
        """Get coordinates for a specific corner"""
        corners = {
            'top-left': (0.1, self.room_h - 0.1),
            'top-right': (self.room_w - 0.1, self.room_h - 0.1),
            'bottom-left': (0.1, 0.1),
            'bottom-right': (self.room_w - 0.1, 0.1)
        }
        x, y = corners.get(corner, (0.1, 0.1))
        return {
            'preferred_position': 'corner',
            'corner': corner,
            'x': x,
            'y': y
        }
    
    def _find_corner_near_window(self) -> Dict[str, Any]:
        """Find corner closest to a window"""
        if not self.windows:
            return self._get_corner_coords('top-left')  # Default
        
        # Find window position
        window = self.windows[0]  # Use first window
        wx, wy = window[0], window[1]
        
        # Find closest corner
        corners = {
            'top-left': (0, self.room_h),
            'top-right': (self.room_w, self.room_h),
            'bottom-left': (0, 0),
            'bottom-right': (self.room_w, 0)
        }
        
        min_dist = float('inf')
        closest = 'top-left'
        for corner, (cx, cy) in corners.items():
            dist = math.hypot(wx - cx, wy - cy)
            if dist < min_dist:
                min_dist = dist
                closest = corner
        
        return self._get_corner_coords(closest)
    
    def _find_corner_away_from_door(self) -> Dict[str, Any]:
        """Find corner farthest from door"""
        if not self.doors:
            return self._get_corner_coords('top-right')  # Default
        
        door = self.doors[0]
        dx, dy = door[0], door[1]
        
        corners = {
            'top-left': (0, self.room_h),
            'top-right': (self.room_w, self.room_h),
            'bottom-left': (0, 0),
            'bottom-right': (self.room_w, 0)
        }
        
        max_dist = 0
        farthest = 'top-right'
        for corner, (cx, cy) in corners.items():
            dist = math.hypot(dx - cx, dy - cy)
            if dist > max_dist:
                max_dist = dist
                farthest = corner
        
        return self._get_corner_coords(farthest)
    
    def _infer_corner_for_furniture(self, furniture_type: str) -> Optional[Dict[str, Any]]:
        """Infer preferred corner for furniture type"""
        # Beds often in corners away from door
        if furniture_type == 'bed':
            return self._find_corner_away_from_door()
        
        # Desks often near windows (top corners)
        if furniture_type == 'desk':
            return self._find_corner_near_window()
        
        return None
    
    def _get_corner_suggestions(self, furniture_type: Optional[str]) -> List[str]:
        """Get suggested corners based on furniture type"""
        if furniture_type == 'bed':
            return ['top-left', 'top-right']  # Away from door typically
        elif furniture_type == 'desk':
            return ['top-left', 'top-right']  # Near windows
        else:
            return ['top-left', 'top-right', 'bottom-left', 'bottom-right']
    
    def _get_wall_coords(self, wall: str) -> Tuple[float, float]:
        """Get representative coordinates for a wall"""
        if wall == 'left':
            return (0, self.room_h / 2)
        elif wall == 'right':
            return (self.room_w, self.room_h / 2)
        elif wall == 'top':
            return (self.room_w / 2, self.room_h)
        elif wall == 'bottom':
            return (self.room_w / 2, 0)
        return (self.room_w / 2, self.room_h / 2)
    
    def _find_wall_with_window(self) -> Dict[str, Any]:
        """Find wall that contains a window"""
        if not self.windows:
            return {'preferred_wall': 'top'}  # Default
        
        window = self.windows[0]
        wx, wy = window[0], window[1]
        
        # Determine which wall based on window position
        if wy > self.room_h * 0.8:  # Near top
            return {'preferred_wall': 'top', 'coordinates': self._get_wall_coords('top')}
        elif wy < self.room_h * 0.2:  # Near bottom
            return {'preferred_wall': 'bottom', 'coordinates': self._get_wall_coords('bottom')}
        elif wx < self.room_w * 0.2:  # Near left
            return {'preferred_wall': 'left', 'coordinates': self._get_wall_coords('left')}
        else:  # Near right
            return {'preferred_wall': 'right', 'coordinates': self._get_wall_coords('right')}
    
    def _find_wall_with_door(self) -> Dict[str, Any]:
        """Find wall that contains the door"""
        if not self.doors:
            return {'preferred_wall': 'bottom'}  # Default
        
        door = self.doors[0]
        dx, dy = door[0], door[1]
        
        # Determine which wall
        if dy < 1:  # Bottom wall
            return {'preferred_wall': 'bottom', 'coordinates': self._get_wall_coords('bottom')}
        elif dy > self.room_h - 1:  # Top wall
            return {'preferred_wall': 'top', 'coordinates': self._get_wall_coords('top')}
        elif dx < 1:  # Left wall
            return {'preferred_wall': 'left', 'coordinates': self._get_wall_coords('left')}
        else:  # Right wall
            return {'preferred_wall': 'right', 'coordinates': self._get_wall_coords('right')}
    
    def _find_longest_wall(self) -> Dict[str, Any]:
        """Find the longest wall"""
        if self.room_w >= self.room_h:
            # Horizontal walls are longer
            return {'preferred_wall': 'top', 'coordinates': self._get_wall_coords('top')}
        else:
            # Vertical walls are longer
            return {'preferred_wall': 'right', 'coordinates': self._get_wall_coords('right')}
    
    def _find_opposite_wall(self) -> Dict[str, Any]:
        """Find wall opposite from current reference"""
        current_furniture = self.context.get_last_mentioned_furniture()
        if not current_furniture:
            return self._find_longest_wall()
        
        # Determine which wall current furniture is on
        fx, fy = current_furniture.x, current_furniture.y
        
        if fx < self.room_w / 2:
            return {'preferred_wall': 'right', 'coordinates': self._get_wall_coords('right')}
        else:
            return {'preferred_wall': 'left', 'coordinates': self._get_wall_coords('left')}
    
    def _infer_wall_for_furniture(self, furniture_type: str) -> Optional[Dict[str, Any]]:
        """Infer preferred wall for furniture type"""
        if furniture_type in ['bed', 'wardrobe', 'bookshelf']:
            return self._find_longest_wall()  # Usually against longest wall
        elif furniture_type == 'desk':
            return self._find_wall_with_window()  # Desks prefer window walls
        return None
    
    def _find_primary_window(self) -> Optional[Tuple]:
        """Find the primary/most important window"""
        if not self.windows:
            return None
        return self.windows[0]  # Use first window
    
    def _find_leftmost_window(self) -> Optional[Tuple]:
        """Find leftmost window"""
        if not self.windows:
            return None
        return min(self.windows, key=lambda w: w[0])
    
    def _find_rightmost_window(self) -> Optional[Tuple]:
        """Find rightmost window"""
        if not self.windows:
            return None
        return max(self.windows, key=lambda w: w[0])
    
    def _find_topmost_window(self) -> Optional[Tuple]:
        """Find topmost window"""
        if not self.windows:
            return None
        return max(self.windows, key=lambda w: w[1])
    
    def _find_bottommost_window(self) -> Optional[Tuple]:
        """Find bottommost window"""
        if not self.windows:
            return None
        return min(self.windows, key=lambda w: w[1])
    
    def _calculate_near_distance(self, furniture_type: Optional[str]) -> float:
        """Calculate appropriate 'near' distance for furniture type"""
        if furniture_type == 'desk':
            return 0.5  # Desks should be close to windows
        elif furniture_type == 'bed':
            return 1.0  # Beds can be further
        else:
            return 1.5  # Default moderate distance
    
    def _calculate_near_window_position(
        self,
        window: Tuple,
        furniture_type: Optional[str]
    ) -> Tuple[float, float]:
        """Calculate position near window"""
        wx, wy, ww, wh = window
        distance = self._calculate_near_distance(furniture_type)
        
        # Position furniture near window (to the side, not blocking)
        if wy > self.room_h * 0.8:  # Window on top wall
            return (wx + ww / 2, wy - distance)
        elif wy < self.room_h * 0.2:  # Window on bottom wall
            return (wx + ww / 2, wy + wh + distance)
        elif wx < self.room_w * 0.2:  # Window on left wall
            return (wx + ww + distance, wy + wh / 2)
        else:  # Window on right wall
            return (wx - distance, wy + wh / 2)


def example_usage():
    """Example of how SpatialResolver works"""
    from nlp.context_manager import ContextManager
    
    context = ContextManager()
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],  # Window at x=2, y=7, width=2, height=1
        "doors": [[4, 0, 2, 1]]  # Door at x=4, y=0, width=2, height=1
    }
    
    resolver = SpatialResolver(context, room_config)
    
    test_cases = [
        "in the corner",
        "the wall with the window",
        "near the window",
        "the longest wall",
        "centered on the wall"
    ]
    
    for test in test_cases:
        if 'corner' in test:
            result = resolver.resolve_corner(test, 'bed')
        elif 'wall' in test:
            result = resolver.resolve_wall(test, 'desk')
        elif 'window' in test:
            result = resolver.resolve_near_window(test, 'desk')
        elif 'center' in test:
            result = resolver.resolve_center(test)
        else:
            continue
        
        print(f"\nInput: {test}")
        print(f"Result: {result}")


if __name__ == "__main__":
    example_usage()





