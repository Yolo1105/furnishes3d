"""
Usage Zones - Models how furniture is actually used, not just its footprint.

Phase 2: Defines access sides, clearances, and interaction arcs for each furniture type.
"""

from typing import Dict, List, Optional, Tuple, Any
from enum import Enum
from dataclasses import dataclass, field
from core.furniture import Furniture
import yaml
from pathlib import Path


class AccessSide(Enum):
    """Sides of furniture that need access"""
    FRONT = "front"
    BACK = "back"
    LEFT = "left"
    RIGHT = "right"
    ALL_SIDES = "all_sides"


@dataclass
class UsageZone:
    """Defines usage zone for a furniture type"""
    furniture_type: str
    access_sides: List[AccessSide]
    clearances: Dict[AccessSide, float]  # Required clearance per side in meters
    interaction_arc: Optional[float] = None  # Degrees (e.g., 90° in front)
    approach_frequency: Dict[AccessSide, str] = field(default_factory=dict)  # HIGH, MEDIUM, LOW
    min_clearance_any_side: Optional[float] = None  # Minimum clearance on at least one side


class UsageZoneManager:
    """Manages usage zone definitions and validation"""
    
    def __init__(self, usage_zones_config_path: Optional[str] = None):
        """Initialize with usage zones from YAML config"""
        self.usage_zones: Dict[str, UsageZone] = {}
        self._load_usage_zones(usage_zones_config_path)
    
    def _load_usage_zones(self, config_path: Optional[str]):
        """Load usage zones from YAML configuration"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "usage_zones.yaml"
        
        if not Path(config_path).exists():
            # Use default usage zones
            self._load_default_usage_zones()
            return
        
        with open(config_path, 'r', encoding='utf-8') as f:
            config = yaml.safe_load(f)
        
        zones_list = config.get('usage_zones', [])
        
        for zone_data in zones_list:
            furniture_type = zone_data['furniture_type']
            
            # Parse access sides
            access_sides = [AccessSide(side) for side in zone_data.get('access_sides', [])]
            
            # Parse clearances
            clearances = {}
            for side_str, clearance in zone_data.get('clearances', {}).items():
                clearances[AccessSide(side_str)] = float(clearance)
            
            # Parse approach frequency
            approach_frequency = {}
            for side_str, freq in zone_data.get('approach_frequency', {}).items():
                approach_frequency[AccessSide(side_str)] = freq
            
            zone = UsageZone(
                furniture_type=furniture_type,
                access_sides=access_sides,
                clearances=clearances,
                interaction_arc=zone_data.get('interaction_arc'),
                approach_frequency=approach_frequency,
                min_clearance_any_side=zone_data.get('min_clearance_any_side')
            )
            
            self.usage_zones[furniture_type] = zone
    
    def _load_default_usage_zones(self):
        """Load default usage zones if YAML doesn't exist"""
        default_zones = [
            UsageZone(
                furniture_type='bed',
                access_sides=[AccessSide.LEFT, AccessSide.RIGHT],
                clearances={AccessSide.LEFT: 0.6, AccessSide.RIGHT: 0.6},
                min_clearance_any_side=0.6,  # At least one side needs 60cm
                approach_frequency={AccessSide.LEFT: 'HIGH', AccessSide.RIGHT: 'HIGH'}
            ),
            UsageZone(
                furniture_type='desk',
                access_sides=[AccessSide.FRONT, AccessSide.BACK],
                clearances={AccessSide.FRONT: 0.5, AccessSide.BACK: 0.8},  # Chair pullback
                interaction_arc=90.0,  # 90° arc in front
                approach_frequency={AccessSide.FRONT: 'HIGH', AccessSide.BACK: 'HIGH'}
            ),
            UsageZone(
                furniture_type='wardrobe',
                access_sides=[AccessSide.FRONT],
                clearances={AccessSide.FRONT: 0.6},  # Door swing clearance
                approach_frequency={AccessSide.FRONT: 'HIGH'}
            ),
            UsageZone(
                furniture_type='chair',
                access_sides=[AccessSide.BACK],
                clearances={AccessSide.BACK: 0.3},  # Pullout clearance
                approach_frequency={AccessSide.BACK: 'MEDIUM'}
            ),
            UsageZone(
                furniture_type='dining_chair',
                access_sides=[AccessSide.BACK],
                clearances={AccessSide.BACK: 0.8},  # Pullout for dining
                approach_frequency={AccessSide.BACK: 'HIGH'}
            ),
            UsageZone(
                furniture_type='sofa',
                access_sides=[AccessSide.FRONT],
                clearances={AccessSide.FRONT: 0.5},  # Approach clearance
                approach_frequency={AccessSide.FRONT: 'HIGH'}
            ),
            UsageZone(
                furniture_type='table',
                access_sides=[AccessSide.ALL_SIDES],
                clearances={AccessSide.ALL_SIDES: 0.6},  # Chair pullout
                approach_frequency={AccessSide.ALL_SIDES: 'MEDIUM'}
            ),
        ]
        
        for zone in default_zones:
            self.usage_zones[zone.furniture_type] = zone
    
    def get_usage_zone(self, furniture_type: str) -> Optional[UsageZone]:
        """Get usage zone for a furniture type"""
        return self.usage_zones.get(furniture_type)
    
    def get_clearance_buffer(self, furniture_type: str, side: AccessSide) -> float:
        """Get required clearance buffer for a specific side"""
        zone = self.get_usage_zone(furniture_type)
        if zone:
            return zone.clearances.get(side, 0.0)
        return 0.0
    
    def get_max_clearance(self, furniture_type: str) -> float:
        """Get maximum clearance requirement for any side"""
        zone = self.get_usage_zone(furniture_type)
        if zone:
            return max(zone.clearances.values()) if zone.clearances else 0.0
        return 0.0
    
    def check_access_clearance(
        self,
        furniture: Furniture,
        other_furniture: List[Furniture],
        room_config: Dict[str, Any]
    ) -> Tuple[bool, Optional[str]]:
        """
        Check if furniture has required access clearances.
        
        Returns:
            (is_valid, reason_if_invalid)
        """
        zone = self.get_usage_zone(furniture.type)
        if not zone:
            return True, None  # No usage zone defined, assume valid
        
        room_w = room_config.get("room_width", 10)
        room_h = room_config.get("room_height", 10)
        
        # Check minimum clearance on at least one side
        if zone.min_clearance_any_side:
            has_clearance = False
            
            # Check left side
            left_clearance = furniture.x
            if left_clearance >= zone.min_clearance_any_side:
                # Check if no furniture blocks this clearance
                blocked = any(
                    f.x + f.width > furniture.x - zone.min_clearance_any_side
                    for f in other_furniture
                )
                if not blocked:
                    has_clearance = True
            
            # Check right side
            if not has_clearance:
                right_clearance = room_w - (furniture.x + furniture.width)
                if right_clearance >= zone.min_clearance_any_side:
                    blocked = any(
                        f.x < furniture.x + furniture.width + zone.min_clearance_any_side
                        for f in other_furniture
                    )
                    if not blocked:
                        has_clearance = True
            
            # Check top side
            if not has_clearance:
                top_clearance = room_h - (furniture.y + furniture.height)
                if top_clearance >= zone.min_clearance_any_side:
                    blocked = any(
                        f.y < furniture.y + furniture.height + zone.min_clearance_any_side
                        for f in other_furniture
                    )
                    if not blocked:
                        has_clearance = True
            
            # Check bottom side
            if not has_clearance:
                bottom_clearance = furniture.y
                if bottom_clearance >= zone.min_clearance_any_side:
                    blocked = any(
                        f.y + f.height > furniture.y - zone.min_clearance_any_side
                        for f in other_furniture
                    )
                    if not blocked:
                        has_clearance = True
            
            if not has_clearance:
                return False, f"No side has required {zone.min_clearance_any_side}m clearance"
        
        # Check specific side clearances
        for side, required_clearance in zone.clearances.items():
            if side == AccessSide.FRONT:
                # Front depends on rotation
                if furniture.rotation == 0:  # Facing up
                    front_clearance = room_h - (furniture.y + furniture.height)
                    blocked = any(
                        f.y < furniture.y + furniture.height + required_clearance
                        for f in other_furniture
                    )
                elif furniture.rotation == 90:  # Facing right
                    front_clearance = room_w - (furniture.x + furniture.width)
                    blocked = any(
                        f.x < furniture.x + furniture.width + required_clearance
                        for f in other_furniture
                    )
                elif furniture.rotation == 180:  # Facing down
                    front_clearance = furniture.y
                    blocked = any(
                        f.y + f.height > furniture.y - required_clearance
                        for f in other_furniture
                    )
                else:  # 270, facing left
                    front_clearance = furniture.x
                    blocked = any(
                        f.x + f.width > furniture.x - required_clearance
                        for f in other_furniture
                    )
                
                if front_clearance < required_clearance or blocked:
                    return False, f"Front clearance {required_clearance}m not met"
            
            elif side == AccessSide.BACK:
                # Similar logic for back
                if furniture.rotation == 0:  # Facing up, back is down
                    back_clearance = furniture.y
                    blocked = any(
                        f.y + f.height > furniture.y - required_clearance
                        for f in other_furniture
                    )
                elif furniture.rotation == 90:  # Facing right, back is left
                    back_clearance = furniture.x
                    blocked = any(
                        f.x + f.width > furniture.x - required_clearance
                        for f in other_furniture
                    )
                elif furniture.rotation == 180:  # Facing down, back is up
                    back_clearance = room_h - (furniture.y + furniture.height)
                    blocked = any(
                        f.y < furniture.y + furniture.height + required_clearance
                        for f in other_furniture
                    )
                else:  # 270, facing left, back is right
                    back_clearance = room_w - (furniture.x + furniture.width)
                    blocked = any(
                        f.x < furniture.x + furniture.width + required_clearance
                        for f in other_furniture
                    )
                
                if back_clearance < required_clearance or blocked:
                    return False, f"Back clearance {required_clearance}m not met"
        
        return True, None


def example_usage():
    """Example of usage zone validation"""
    from core.furniture import Furniture
    
    manager = UsageZoneManager()
    
    # Check bed clearance
    bed = Furniture(
        id="bed_1",
        x=2.0, y=1.5,
        width=2.0, height=1.5,
        type="bed",
        rotation=0
    )
    
    other_furniture = []
    room_config = {"room_width": 10, "room_height": 8}
    
    is_valid, reason = manager.check_access_clearance(bed, other_furniture, room_config)
    print(f"Bed clearance valid: {is_valid}")
    if reason:
        print(f"  Reason: {reason}")


if __name__ == "__main__":
    example_usage()


