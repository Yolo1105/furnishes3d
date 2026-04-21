"""
Geometry utility functions for rectangle and point calculations.
Handles door/window rectangles consistently across the codebase.
"""
import math
from typing import Tuple, Union, List


def distance_to_rectangle(center_x: float, center_y: float, 
                         rect_x: float, rect_y: float, 
                         rect_w: float, rect_h: float) -> float:
    """
    Calculate distance from point to nearest edge of rectangle.
    
    Args:
        center_x, center_y: Point coordinates
        rect_x, rect_y: Rectangle top-left corner
        rect_w, rect_h: Rectangle width and height
    
    Returns:
        Distance to nearest edge (0 if point is inside rectangle)
    """
    rect_center_x = rect_x + rect_w / 2
    rect_center_y = rect_y + rect_h / 2
    
    # Distance to center (simple approximation)
    # For more accuracy, compute distance to nearest edge
    dx = max(abs(center_x - rect_center_x) - rect_w/2, 0)
    dy = max(abs(center_y - rect_center_y) - rect_h/2, 0)
    return math.sqrt(dx**2 + dy**2)


def point_in_rectangle(px: float, py: float, 
                      rect_x: float, rect_y: float, 
                      rect_w: float, rect_h: float) -> bool:
    """
    Check if point is inside rectangle.
    
    Args:
        px, py: Point coordinates
        rect_x, rect_y: Rectangle top-left corner
        rect_w, rect_h: Rectangle width and height
    
    Returns:
        True if point is inside rectangle
    """
    return (rect_x <= px < rect_x + rect_w and 
            rect_y <= py < rect_y + rect_h)


def rectangle_center(rect: Union[List, Tuple]) -> Tuple[float, float]:
    """
    Extract center point from rectangle [x, y, w, h] or (x, y, w, h).
    
    Args:
        rect: Rectangle as [x, y, w, h] or (x, y, w, h)
    
    Returns:
        (center_x, center_y) tuple
    """
    if len(rect) >= 4:
        return (rect[0] + rect[2]/2, rect[1] + rect[3]/2)
    elif len(rect) == 2:
        return (rect[0], rect[1])
    else:
        raise ValueError(f"Invalid rectangle format: {rect}")


def distance_to_rectangle_from_rect(rect: Union[List, Tuple], 
                                    center_x: float, center_y: float) -> float:
    """
    Calculate distance from point to rectangle, handling both [x,y,w,h] and [x,y] formats.
    
    Args:
        rect: Rectangle as [x, y, w, h] or point as [x, y]
        center_x, center_y: Point coordinates
    
    Returns:
        Distance to rectangle/point
    """
    if len(rect) >= 4:
        return distance_to_rectangle(center_x, center_y, rect[0], rect[1], rect[2], rect[3])
    elif len(rect) == 2:
        return math.sqrt((center_x - rect[0])**2 + (center_y - rect[1])**2)
    else:
        raise ValueError(f"Invalid rectangle format: {rect}")

