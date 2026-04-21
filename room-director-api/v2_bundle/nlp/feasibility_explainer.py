"""
Feasibility Explainer - Explains why certain requests are not feasible.

Phase 7: Provides helpful explanations when constraints cannot be satisfied,
suggesting alternatives and workarounds.
"""

from typing import Dict, List, Optional, Any, Tuple
from core.furniture import Furniture
from core.config_loader import ConfigLoader
import math


class FeasibilityExplainer:
    """Explains feasibility issues and suggests alternatives"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize with room configuration"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 10)
        self.room_area = self.room_w * self.room_h
    
    def check_furniture_fits(
        self,
        furniture_type: str,
        width: float,
        height: float,
        current_layout: List[Furniture]
    ) -> Tuple[bool, Optional[str]]:
        """
        Check if furniture can fit in the room.
        
        Returns:
            (fits, explanation_if_not)
        """
        # Check if furniture fits in room dimensions
        if width > self.room_w or height > self.room_h:
            return False, f"A {furniture_type} ({width:.1f}m x {height:.1f}m) is too large for this room ({self.room_w:.1f}m x {self.room_h:.1f}m)"
        
        # Check available space
        occupied_area = sum(f.width * f.height for f in current_layout)
        furniture_area = width * height
        available = self.room_area - occupied_area
        
        if furniture_area > available:
            return False, f"Not enough space. Need {furniture_area:.1f}m² but only {available:.1f}m² available. Consider removing {len(current_layout)} existing item(s)."
        
        return True, None
    
    def check_corner_fits(
        self,
        furniture_type: str,
        width: float,
        height: float,
        corner: str
    ) -> Tuple[bool, Optional[str], Optional[Tuple[float, float]]]:
        """
        Check if furniture fits in a specific corner.
        
        Returns:
            (fits, explanation_if_not, alternative_position)
        """
        # Corner coordinates
        corners = {
            'top-left': (0.1, self.room_h - height - 0.1),
            'top-right': (self.room_w - width - 0.1, self.room_h - height - 0.1),
            'bottom-left': (0.1, 0.1),
            'bottom-right': (self.room_w - width - 0.1, 0.1)
        }
        
        if corner not in corners:
            return False, f"Unknown corner: {corner}", None
        
        x, y = corners[corner]
        
        # Check if fits
        if x < 0 or y < 0 or x + width > self.room_w or y + height > self.room_h:
            # Suggest alternative: along wall
            if corner.startswith('top') or corner.startswith('bottom'):
                alt_x = (self.room_w - width) / 2
                alt_y = 0.1 if corner.startswith('bottom') else self.room_h - height - 0.1
                return False, f"That corner is too small for a {furniture_type}. I can place it along the wall instead.", (alt_x, alt_y)
            else:
                alt_x = 0.1 if 'left' in corner else self.room_w - width - 0.1
                alt_y = (self.room_h - height) / 2
                return False, f"That corner is too small for a {furniture_type}. I can place it along the wall instead.", (alt_x, alt_y)
        
        return True, None, (x, y)
    
    def check_window_proximity_feasible(
        self,
        furniture_type: str,
        width: float,
        height: float,
        min_distance: float = 0.5
    ) -> Tuple[bool, Optional[str], Optional[Tuple[float, float]]]:
        """
        Check if furniture can be placed near a window.
        
        Returns:
            (feasible, explanation_if_not, suggested_position)
        """
        windows = self.room_config.get("windows", [])
        if not windows:
            return False, "There are no windows in this room configuration", None
        
        window = windows[0]  # Use first window
        wx, wy, ww, wh = window
        
        # Calculate position near window
        if wy > self.room_h * 0.8:  # Window on top wall
            suggested_y = wy - height - min_distance
            suggested_x = wx + (ww - width) / 2
        elif wy < self.room_h * 0.2:  # Window on bottom wall
            suggested_y = wy + wh + min_distance
            suggested_x = wx + (ww - width) / 2
        elif wx < self.room_w * 0.2:  # Window on left wall
            suggested_x = wx + ww + min_distance
            suggested_y = wy + (wh - height) / 2
        else:  # Window on right wall
            suggested_x = wx - width - min_distance
            suggested_y = wy + (wh - height) / 2
        
        # Check if suggested position is valid
        if (suggested_x < 0 or suggested_y < 0 or 
            suggested_x + width > self.room_w or 
            suggested_y + height > self.room_h):
            return False, f"Cannot place {furniture_type} near the window - not enough space. Would you like it elsewhere?", None
        
        return True, None, (suggested_x, suggested_y)
    
    def explain_constraint_conflict(
        self,
        furniture_type: str,
        conflicting_constraints: List[str]
    ) -> str:
        """Explain when constraints conflict with each other"""
        if len(conflicting_constraints) == 2:
            return f"Cannot satisfy both '{conflicting_constraints[0]}' and '{conflicting_constraints[1]}' for {furniture_type}. Which is more important?"
        
        return f"These constraints conflict for {furniture_type}: {', '.join(conflicting_constraints)}. Please prioritize which is most important."
    
    def suggest_alternatives(
        self,
        furniture_type: str,
        failed_constraint: str,
        current_layout: List[Furniture]
    ) -> List[str]:
        """Suggest alternatives when a constraint cannot be satisfied"""
        suggestions = []
        
        if failed_constraint == "near_window":
            suggestions.append(f"Place {furniture_type} along a wall instead")
            suggestions.append(f"Place {furniture_type} in a corner")
        
        elif failed_constraint == "corner":
            suggestions.append(f"Place {furniture_type} along the longest wall")
            suggestions.append(f"Place {furniture_type} in the center")
        
        elif failed_constraint == "must_touch_wall":
            suggestions.append(f"Place {furniture_type} floating in the room")
            suggestions.append(f"Place {furniture_type} near a wall (not touching)")
        
        elif failed_constraint == "too_large":
            try:
                spec = ConfigLoader.get_furniture_spec(furniture_type)
                suggestions.append(f"Use a smaller {furniture_type} (current: {spec.width:.1f}m x {spec.height:.1f}m)")
            except:
                suggestions.append(f"Choose a smaller size for {furniture_type}")
            suggestions.append("Remove some existing furniture to make space")
        
        elif failed_constraint == "no_space":
            suggestions.append(f"Remove {len(current_layout)} existing item(s) to make space")
            suggestions.append("Choose smaller furniture sizes")
            suggestions.append("Place furniture closer together")
        
        return suggestions


def example_usage():
    """Example of how FeasibilityExplainer works"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]]
    }
    
    explainer = FeasibilityExplainer(room_config)
    
    # Test feasibility checks
    fits, explanation = explainer.check_furniture_fits("king_bed", 2.0, 2.0, [])
    print(f"King bed fits: {fits}")
    if explanation:
        print(f"  Explanation: {explanation}")
    
    fits, explanation, alt_pos = explainer.check_corner_fits("desk", 2.0, 1.0, "top-left")
    print(f"\nDesk in corner: {fits}")
    if explanation:
        print(f"  Explanation: {explanation}")
        if alt_pos:
            print(f"  Alternative: {alt_pos}")


if __name__ == "__main__":
    example_usage()





