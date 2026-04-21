"""
Feature Constraints - Handles room features (outlets, switches, vents, radiators).

Phase 8: Makes furniture seek outlets, avoid blocking vents/switches.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass
from enum import Enum
import math


class FeatureType(Enum):
    """Types of room features"""
    OUTLET = "outlet"
    SWITCH = "switch"
    VENT = "vent"
    RADIATOR = "radiator"
    BUILT_IN = "built_in"
    CABLE = "cable"


@dataclass
class RoomFeature:
    """Represents a room feature"""
    feature_type: FeatureType
    position: Tuple[float, float]  # (x, y)
    size: Optional[Tuple[float, float]] = None  # (width, height) if applicable
    wall: Optional[str] = None  # "north", "south", "east", "west"
    description: str = ""


class FeatureConstraintManager:
    """Manages room feature constraints"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize with room configuration"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 8)
        self.features: List[RoomFeature] = []
        self._load_features()
    
    def _load_features(self):
        """Load features from room config"""
        room_features = self.room_config.get("room_features", {})
        
        # Load outlets
        for outlet in room_features.get("outlets", []):
            if isinstance(outlet, (list, tuple)) and len(outlet) >= 2:
                position = (outlet[0], outlet[1])
                wall = outlet[2] if len(outlet) > 2 else None
                
                self.features.append(RoomFeature(
                    feature_type=FeatureType.OUTLET,
                    position=position,
                    wall=wall,
                    description=f"Outlet at ({position[0]:.1f}, {position[1]:.1f})"
                ))
        
        # Load switches
        for switch in room_features.get("switches", []):
            if isinstance(switch, (list, tuple)) and len(switch) >= 2:
                position = (switch[0], switch[1])
                wall = switch[2] if len(switch) > 2 else None
                
                self.features.append(RoomFeature(
                    feature_type=FeatureType.SWITCH,
                    position=position,
                    wall=wall,
                    description=f"Switch at ({position[0]:.1f}, {position[1]:.1f})"
                ))
        
        # Load vents
        for vent in room_features.get("vents", []):
            if isinstance(vent, (list, tuple)) and len(vent) >= 2:
                position = (vent[0], vent[1])
                size = (vent[2], vent[3]) if len(vent) >= 4 else (0.3, 0.1)
                
                self.features.append(RoomFeature(
                    feature_type=FeatureType.VENT,
                    position=position,
                    size=size,
                    description=f"Vent at ({position[0]:.1f}, {position[1]:.1f})"
                ))
        
        # Load radiators
        for radiator in room_features.get("radiators", []):
            if isinstance(radiator, (list, tuple)) and len(radiator) >= 2:
                position = (radiator[0], radiator[1])
                wall = radiator[2] if len(radiator) > 2 else None
                
                self.features.append(RoomFeature(
                    feature_type=FeatureType.RADIATOR,
                    position=position,
                    wall=wall,
                    description=f"Radiator at ({position[0]:.1f}, {position[1]:.1f})"
                ))
    
    def score_outlet_proximity(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_width: float,
        furniture_height: float,
        furniture_type: str
    ) -> float:
        """
        Score how close furniture is to outlets.
        
        Some furniture needs outlets (desk, TV stand).
        
        Returns:
            Score from 0.0 (far) to 1.0 (close)
        """
        # Furniture types that need outlets
        outlet_needing = ['desk', 'tv_stand', 'table']
        
        if furniture_type not in outlet_needing:
            return 0.5  # Neutral
        
        outlets = [f for f in self.features if f.feature_type == FeatureType.OUTLET]
        
        if not outlets:
            return 0.5  # No outlets, neutral
        
        furniture_center_x = furniture_x + furniture_width / 2
        furniture_center_y = furniture_y + furniture_height / 2
        
        min_distance = float('inf')
        
        for outlet in outlets:
            distance = math.sqrt(
                (furniture_center_x - outlet.position[0])**2 +
                (furniture_center_y - outlet.position[1])**2
            )
            min_distance = min(min_distance, distance)
        
        # Score: closer is better (within 2m is ideal)
        if min_distance <= 2.0:
            return 1.0 - (min_distance / 2.0) * 0.5  # 1.0 at 0m, 0.5 at 2m
        else:
            return max(0.0, 0.5 - (min_distance - 2.0) / 4.0)  # Decay beyond 2m
    
    def check_blocks_feature(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_width: float,
        furniture_height: float
    ) -> Tuple[bool, Optional[RoomFeature]]:
        """
        Check if furniture blocks a feature (vent, switch, radiator).
        
        Returns:
            (blocks_feature, blocked_feature)
        """
        furniture_center_x = furniture_x + furniture_width / 2
        furniture_center_y = furniture_y + furniture_height / 2
        
        # Features that shouldn't be blocked
        blocking_features = [FeatureType.VENT, FeatureType.SWITCH, FeatureType.RADIATOR]
        
        for feature in self.features:
            if feature.feature_type not in blocking_features:
                continue
            
            # Check if furniture overlaps with feature
            if feature.size:
                # Feature has size (vent)
                feature_x, feature_y = feature.position
                feature_w, feature_h = feature.size
                
                # Check overlap
                if not (furniture_x + furniture_width < feature_x or
                       furniture_x > feature_x + feature_w or
                       furniture_y + furniture_height < feature_y or
                       furniture_y > feature_y + feature_h):
                    return True, feature
            else:
                # Point feature (switch)
                feature_x, feature_y = feature.position
                
                # Check if furniture covers feature
                if (furniture_x <= feature_x <= furniture_x + furniture_width and
                   furniture_y <= feature_y <= furniture_y + furniture_height):
                    return True, feature
        
        return False, None
    
    def score_cable_proximity(
        self,
        furniture_x: float,
        furniture_y: float,
        furniture_type: str
    ) -> float:
        """
        Score proximity to cable connection (for TV).
        
        Returns:
            Score from 0.0 (far) to 1.0 (close)
        """
        if furniture_type != 'tv_stand':
            return 0.5
        
        # Look for outlets (cable usually near outlet)
        outlets = [f for f in self.features if f.feature_type == FeatureType.OUTLET]
        
        if not outlets:
            return 0.5
        
        furniture_center_x = furniture_x
        furniture_center_y = furniture_y
        
        min_distance = float('inf')
        
        for outlet in outlets:
            distance = math.sqrt(
                (furniture_center_x - outlet.position[0])**2 +
                (furniture_center_y - outlet.position[1])**2
            )
            min_distance = min(min_distance, distance)
        
        # Score: closer is better
        if min_distance <= 1.0:
            return 1.0
        else:
            return max(0.0, 1.0 - (min_distance - 1.0) / 2.0)


def example_usage():
    """Example of feature constraint usage"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "room_features": {
            "outlets": [[2, 1, "south"], [8, 1, "south"]],
            "switches": [[0.5, 0.5]],
            "vents": [[5, 0, 0.3, 0.1]]
        }
    }
    
    manager = FeatureConstraintManager(room_config)
    
    # Score desk position
    score = manager.score_outlet_proximity(2.0, 1.0, 1.2, 0.6, "desk")
    print(f"Desk outlet proximity score: {score:.2f}")
    
    # Check if blocks vent
    blocks, feature = manager.check_blocks_feature(4.8, 0, 1.0, 0.5)
    if blocks:
        print(f"Furniture blocks: {feature.description}")


if __name__ == "__main__":
    example_usage()





