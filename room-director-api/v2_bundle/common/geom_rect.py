"""
Geometry utilities for rectangle operations.
Standardizes door/window representation as rectangles [x, y, w, h].
"""
import math
from typing import Tuple, List


def rect_center(rect: Tuple[float, float, float, float]) -> Tuple[float, float]:
    """
    Get the center point of a rectangle.
    
    Args:
        rect: Rectangle as (x, y, width, height)
    
    Returns:
        (center_x, center_y)
    """
    x, y, w, h = rect
    return (x + w / 2, y + h / 2)


def distance_point_to_rect(px: float, py: float, rect: Tuple[float, float, float, float]) -> float:
    """
    Calculate the minimum distance from a point to a rectangle (edge distance).
    
    Args:
        px, py: Point coordinates
        rect: Rectangle as (x, y, width, height)
    
    Returns:
        Minimum distance from point to rectangle edge (0 if point is inside)
    """
    x, y, w, h = rect
    x_min, x_max = x, x + w
    y_min, y_max = y, y + h
    
    # If point is inside rectangle, distance is 0
    if x_min <= px <= x_max and y_min <= py <= y_max:
        return 0.0
    
    # Find closest point on rectangle edge
    closest_x = max(x_min, min(px, x_max))
    closest_y = max(y_min, min(py, y_max))
    
    # Distance from point to closest edge point
    return math.sqrt((px - closest_x)**2 + (py - closest_y)**2)


def distance_rect_to_rect(rect1: Tuple[float, float, float, float], 
                          rect2: Tuple[float, float, float, float]) -> float:
    """
    Calculate the minimum distance between two rectangles (edge-to-edge).
    
    Args:
        rect1, rect2: Rectangles as (x, y, width, height)
    
    Returns:
        Minimum distance between rectangles (0 if they overlap)
    """
    x1, y1, w1, h1 = rect1
    x2, y2, w2, h2 = rect2
    
    # Check if rectangles overlap
    if rect_intersects_rect(rect1, rect2):
        return 0.0
    
    # Find closest points on each rectangle
    x1_min, x1_max = x1, x1 + w1
    y1_min, y1_max = y1, y1 + h1
    x2_min, x2_max = x2, x2 + w2
    y2_min, y2_max = y2, y2 + h2
    
    # Calculate horizontal and vertical gaps
    dx = 0.0
    if x1_max < x2_min:
        dx = x2_min - x1_max
    elif x2_max < x1_min:
        dx = x1_min - x2_max
    
    dy = 0.0
    if y1_max < y2_min:
        dy = y2_min - y1_max
    elif y2_max < y1_min:
        dy = y1_min - y2_max
    
    return math.sqrt(dx**2 + dy**2)


def rect_intersects_rect(rect1: Tuple[float, float, float, float],
                        rect2: Tuple[float, float, float, float]) -> bool:
    """
    Check if two rectangles intersect (overlap).
    
    Args:
        rect1, rect2: Rectangles as (x, y, width, height)
    
    Returns:
        True if rectangles overlap
    """
    x1, y1, w1, h1 = rect1
    x2, y2, w2, h2 = rect2
    
    return not (x1 + w1 <= x2 or x2 + w2 <= x1 or y1 + h1 <= y2 or y2 + h2 <= y1)


def inflate_rect(rect: Tuple[float, float, float, float], margin: float) -> Tuple[float, float, float, float]:
    """
    Inflate a rectangle by adding margin on all sides.
    
    Args:
        rect: Rectangle as (x, y, width, height)
        margin: Margin to add (in meters)
    
    Returns:
        Inflated rectangle as (x, y, width, height)
    """
    x, y, w, h = rect
    return (x - margin, y - margin, w + 2 * margin, h + 2 * margin)


def rect_contains_point(rect: Tuple[float, float, float, float], 
                        px: float, py: float) -> bool:
    """
    Check if a point is inside a rectangle.
    
    Args:
        rect: Rectangle as (x, y, width, height)
        px, py: Point coordinates
    
    Returns:
        True if point is inside rectangle
    """
    x, y, w, h = rect
    return x <= px <= x + w and y <= py <= y + h


def rect_area(rect: Tuple[float, float, float, float]) -> float:
    """
    Calculate the area of a rectangle.
    
    Args:
        rect: Rectangle as (x, y, width, height)
    
    Returns:
        Area
    """
    _, _, w, h = rect
    return w * h

