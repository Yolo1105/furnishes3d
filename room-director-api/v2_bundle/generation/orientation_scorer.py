"""
Orientation Scorer - Scores furniture positions by how well they face focal points.

Phase 3: Calculates optimal rotation and scores candidates based on orientation quality.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture
from generation.focal_point_detector import FocalPointDetector, FocalPoint, FocalPointType
import math


class OrientationScorer:
    """Scores furniture orientation toward focal points"""
    
    def __init__(self, focal_point_detector: FocalPointDetector):
        """Initialize with focal point detector"""
        self.detector = focal_point_detector
    
    def calculate_optimal_rotation(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_width: float,
        furniture_height: float,
        target_focal_point: FocalPoint
    ) -> int:
        """
        Calculate optimal rotation to face a focal point.
        
        Returns:
            Rotation angle in degrees (0, 90, 180, or 270)
        """
        furniture_center_x = furniture_x + furniture_width / 2
        furniture_center_y = furniture_y + furniture_height / 2
        
        target_x, target_y = target_focal_point.position
        
        # Calculate angle from furniture center to focal point
        dx = target_x - furniture_center_x
        dy = target_y - furniture_center_y
        
        angle_rad = math.atan2(dy, dx)
        angle_deg = math.degrees(angle_rad)
        
        # Normalize to 0-360
        angle_deg = angle_deg % 360
        
        # Snap to 90-degree increments
        # Determine which direction furniture should face
        if -45 <= angle_deg < 45 or angle_deg >= 315:
            return 0  # Facing right
        elif 45 <= angle_deg < 135:
            return 90  # Facing up
        elif 135 <= angle_deg < 225:
            return 180  # Facing left
        else:  # 225 <= angle_deg < 315
            return 270  # Facing down
    
    def score_orientation(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_width: float,
        furniture_height: float,
        rotation: int,
        furniture_type: str
    ) -> float:
        """
        Score how well furniture is oriented toward relevant focal points.
        
        Returns:
            Score from 0.0 (poor) to 1.0 (excellent)
        """
        # Get relevant focal points for this furniture type
        relevant_focal_points = self.detector.get_focal_points_for_furniture(furniture_type)
        
        if not relevant_focal_points:
            return 0.5  # Neutral score if no focal points
        
        # Score against primary focal point
        primary_fp = relevant_focal_points[0]
        
        # Calculate optimal rotation
        optimal_rotation = self.calculate_optimal_rotation(
            furniture_x, furniture_y, furniture_width, furniture_height, primary_fp
        )
        
        # Calculate rotation difference
        rotation_diff = abs(rotation - optimal_rotation)
        rotation_diff = min(rotation_diff, 360 - rotation_diff)  # Handle wrap-around
        
        # Score based on how close to optimal
        # 0° difference = 1.0, 90° difference = 0.5, 180° difference = 0.0
        orientation_score = 1.0 - (rotation_diff / 180.0)
        
        # For TV viewing, also consider distance
        if primary_fp.focal_type == FocalPointType.TV and primary_fp.viewing_distance:
            furniture_center_x = furniture_x + furniture_width / 2
            furniture_center_y = furniture_y + furniture_height / 2
            distance = math.sqrt(
                (furniture_center_x - primary_fp.position[0])**2 +
                (furniture_center_y - primary_fp.position[1])**2
            )
            
            # Score distance (closer to optimal viewing distance is better)
            distance_diff = abs(distance - primary_fp.viewing_distance)
            distance_score = max(0, 1.0 - distance_diff / primary_fp.viewing_distance)
            
            # Combine orientation and distance scores
            return 0.7 * orientation_score + 0.3 * distance_score
        
        return orientation_score
    
    def score_position_for_focal_point(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_width: float,
        furniture_height: float,
        furniture_type: str
    ) -> Tuple[float, Optional[FocalPoint], int]:
        """
        Score a position and return best orientation.
        
        Returns:
            (best_score, best_focal_point, optimal_rotation)
        """
        relevant_focal_points = self.detector.get_focal_points_for_furniture(furniture_type)
        
        if not relevant_focal_points:
            return 0.5, None, 0
        
        best_score = 0.0
        best_fp = None
        best_rotation = 0
        
        for fp in relevant_focal_points:
            optimal_rotation = self.calculate_optimal_rotation(
                furniture_x, furniture_y, furniture_width, furniture_height, fp
            )
            
            score = self.score_orientation(
                furniture_x, furniture_y, furniture_width, furniture_height,
                optimal_rotation, furniture_type
            )
            
            # Weight by focal point importance
            weighted_score = score * fp.importance
            
            if weighted_score > best_score:
                best_score = weighted_score
                best_fp = fp
                best_rotation = optimal_rotation
        
        return best_score, best_fp, best_rotation


def example_usage():
    """Example of orientation scoring"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],
        "tv_positions": [[5, 7.5, 2.5]]
    }
    
    detector = FocalPointDetector(room_config)
    scorer = OrientationScorer(detector)
    
    # Score sofa position
    score, fp, rotation = scorer.score_position_for_focal_point(
        3.0, 2.0, 1.8, 0.8, "sofa"
    )
    
    print(f"Sofa orientation score: {score:.2f}")
    print(f"Best focal point: {fp.description if fp else 'None'}")
    print(f"Optimal rotation: {rotation}°")


if __name__ == "__main__":
    example_usage()





