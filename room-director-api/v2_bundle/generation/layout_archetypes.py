"""
Layout Archetypes - Proven interior design patterns.

Phase 7: Defines archetypal layouts per room type as soft placement guides.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
from enum import Enum
import yaml
from pathlib import Path
from core.furniture import Furniture


class RoomType(Enum):
    """Room types"""
    BEDROOM = "bedroom"
    LIVING_ROOM = "living_room"
    HOME_OFFICE = "home_office"
    STUDIO = "studio"
    DINING_ROOM = "dining_room"


@dataclass
class ArchetypeRule:
    """A rule within an archetype"""
    furniture_type: str
    position_constraint: str  # "centered_on_wall", "flanking", "opposite", "corner"
    target: Optional[str] = None  # Target furniture or wall
    distance_range: Optional[Tuple[float, float]] = None
    priority: float = 1.0  # Rule importance


@dataclass
class LayoutArchetype:
    """An archetypal layout pattern"""
    name: str
    room_type: RoomType
    description: str
    rules: List[ArchetypeRule]
    priority: float = 1.0  # Archetype importance


class LayoutArchetypeManager:
    """Manages layout archetypes"""
    
    def __init__(self, archetypes_config_path: Optional[str] = None):
        """Initialize with archetypes from YAML config"""
        self.archetypes: Dict[str, List[LayoutArchetype]] = {}
        self._load_archetypes(archetypes_config_path)
    
    def _load_archetypes(self, config_path: Optional[str]):
        """Load archetypes from YAML configuration"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "layout_archetypes.yaml"
        
        if not Path(config_path).exists():
            # Use default archetypes
            self._load_default_archetypes()
            return
        
        with open(config_path, 'r', encoding='utf-8') as f:
            config = yaml.safe_load(f)
        
        for room_type_str, archetypes_list in config.items():
            if room_type_str == 'default':
                continue
            
            room_type = RoomType(room_type_str)
            archetypes = []
            
            for arch_data in archetypes_list:
                rules = []
                for rule_data in arch_data.get('rules', []):
                    rules.append(ArchetypeRule(
                        furniture_type=rule_data['furniture_type'],
                        position_constraint=rule_data['position_constraint'],
                        target=rule_data.get('target'),
                        distance_range=tuple(rule_data['distance_range']) if 'distance_range' in rule_data else None,
                        priority=rule_data.get('priority', 1.0)
                    ))
                
                archetype = LayoutArchetype(
                    name=arch_data['name'],
                    room_type=room_type,
                    description=arch_data.get('description', ''),
                    rules=rules,
                    priority=arch_data.get('priority', 1.0)
                )
                
                archetypes.append(archetype)
            
            self.archetypes[room_type_str] = archetypes
    
    def _load_default_archetypes(self):
        """Load default archetypes if YAML doesn't exist"""
        # Bedroom: Centered Bed
        bedroom_centered = LayoutArchetype(
            name="centered_bed",
            room_type=RoomType.BEDROOM,
            description="Bed centered on main wall with flanking nightstands",
            rules=[
                ArchetypeRule('bed', 'centered_on_wall', 'longest_wall', priority=1.0),
                ArchetypeRule('nightstand', 'flanking', 'bed', distance_range=(0.0, 0.2), priority=0.8),
                ArchetypeRule('dresser', 'opposite', 'bed', priority=0.6),
                ArchetypeRule('wardrobe', 'corner', None, priority=0.5)
            ],
            priority=1.0
        )
        
        # Living Room: Focal Point
        living_focal = LayoutArchetype(
            name="focal_point",
            room_type=RoomType.LIVING_ROOM,
            description="Sofa facing focal point with coffee table",
            rules=[
                ArchetypeRule('sofa', 'facing', 'tv_stand', distance_range=(2.0, 3.0), priority=1.0),
                ArchetypeRule('coffee_table', 'in_front', 'sofa', distance_range=(0.4, 0.8), priority=0.9),
                ArchetypeRule('chair', 'flanking', 'sofa', priority=0.6)
            ],
            priority=1.0
        )
        
        # Home Office: Window Desk
        office_window = LayoutArchetype(
            name="window_desk",
            room_type=RoomType.HOME_OFFICE,
            description="Desk facing or perpendicular to window",
            rules=[
                ArchetypeRule('desk', 'facing', 'window', priority=1.0),
                ArchetypeRule('chair', 'in_front', 'desk', distance_range=(0.4, 0.6), priority=0.9),
                ArchetypeRule('bookshelf', 'behind', 'desk', priority=0.6)
            ],
            priority=1.0
        )
        
        self.archetypes = {
            'bedroom': [bedroom_centered],
            'living_room': [living_focal],
            'home_office': [office_window]
        }
    
    def get_archetypes_for_room(self, room_type: str) -> List[LayoutArchetype]:
        """Get archetypes for a room type"""
        return self.archetypes.get(room_type, [])
    
    def score_candidate_by_archetype(
        self,
        furniture_type: str,
        candidate_x: float,
        candidate_y: float,
        furniture_width: float,
        furniture_height: float,
        placed_furniture: List[Furniture],
        room_config: Dict[str, Any],
        room_type: str
    ) -> float:
        """
        Score a candidate position based on archetype rules.
        
        Returns:
            Score bonus (higher = better match to archetype)
        """
        archetypes = self.get_archetypes_for_room(room_type)
        
        if not archetypes:
            return 0.0  # No archetype match
        
        best_score = 0.0
        
        for archetype in archetypes:
            # Find rules for this furniture type
            relevant_rules = [r for r in archetype.rules if r.furniture_type == furniture_type]
            
            if not relevant_rules:
                continue
            
            archetype_score = 0.0
            
            for rule in relevant_rules:
                rule_score = self._evaluate_rule(
                    rule, candidate_x, candidate_y, furniture_width, furniture_height,
                    placed_furniture, room_config
                )
                
                archetype_score += rule_score * rule.priority
            
            # Weight by archetype priority
            weighted_score = archetype_score * archetype.priority
            best_score = max(best_score, weighted_score)
        
        return best_score
    
    def _evaluate_rule(
        self,
        rule: ArchetypeRule,
        x: float,
        y: float,
        width: float,
        height: float,
        placed_furniture: List[Furniture],
        room_config: Dict[str, Any]
    ) -> float:
        """Evaluate a single archetype rule"""
        room_w = room_config.get("room_width", 10)
        room_h = room_config.get("room_height", 10)
        
        furniture_center_x = x + width / 2
        furniture_center_y = y + height / 2
        
        if rule.position_constraint == 'centered_on_wall':
            if rule.target == 'longest_wall':
                # Find longest wall
                longest_wall = 'north' if room_h > room_w else 'east'
                
                if longest_wall == 'north':
                    # Check if centered on north wall
                    wall_center_x = room_w / 2
                    distance_from_center = abs(furniture_center_x - wall_center_x)
                    score = 1.0 - min(distance_from_center / (room_w / 2), 1.0)
                else:
                    wall_center_y = room_h / 2
                    distance_from_center = abs(furniture_center_y - wall_center_y)
                    score = 1.0 - min(distance_from_center / (room_h / 2), 1.0)
                
                return score
        
        elif rule.position_constraint == 'flanking':
            # Find target furniture
            target_furniture = [f for f in placed_furniture if f.type == rule.target]
            if not target_furniture:
                return 0.0
            
            target = target_furniture[0]
            target_center_x = target.x + target.width / 2
            
            # Check if on left or right side
            if abs(furniture_center_x - target_center_x) < 1.0:  # Within 1m
                if rule.distance_range:
                    distance = abs(furniture_center_x - target_center_x) - (target.width / 2 + width / 2)
                    if rule.distance_range[0] <= distance <= rule.distance_range[1]:
                        return 1.0
                    else:
                        return 0.5  # Close but not perfect
        
        elif rule.position_constraint == 'opposite':
            # Find target furniture
            target_furniture = [f for f in placed_furniture if f.type == rule.target]
            if not target_furniture:
                return 0.0
            
            target = target_furniture[0]
            target_center = (target.x + target.width / 2, target.y + target.height / 2)
            
            # Check if on opposite side of room
            room_center = (room_w / 2, room_h / 2)
            
            # Vector from room center to target
            dx = target_center[0] - room_center[0]
            dy = target_center[1] - room_center[1]
            
            # Vector from room center to candidate
            cand_dx = furniture_center_x - room_center[0]
            cand_dy = furniture_center_y - room_center[1]
            
            # Check if opposite direction
            dot_product = dx * cand_dx + dy * cand_dy
            if dot_product < 0:  # Opposite directions
                return 1.0
            else:
                return 0.3
        
        elif rule.position_constraint == 'facing':
            # Similar to opposite but with distance constraint
            target_furniture = [f for f in placed_furniture if f.type == rule.target]
            if not target_furniture:
                return 0.0
            
            target = target_furniture[0]
            target_center = (target.x + target.width / 2, target.y + target.height / 2)
            
            distance = ((furniture_center_x - target_center[0])**2 +
                       (furniture_center_y - target_center[1])**2)**0.5
            
            if rule.distance_range:
                if rule.distance_range[0] <= distance <= rule.distance_range[1]:
                    return 1.0
                else:
                    # Score based on how close to ideal distance
                    ideal_distance = (rule.distance_range[0] + rule.distance_range[1]) / 2
                    distance_diff = abs(distance - ideal_distance)
                    max_diff = max(rule.distance_range[1] - ideal_distance, ideal_distance - rule.distance_range[0])
                    return max(0.0, 1.0 - distance_diff / max_diff)
        
        elif rule.position_constraint == 'corner':
            # Check if in corner
            margin = 1.0
            in_corner = (
                (x < margin and y < margin) or
                (x < margin and y + height > room_h - margin) or
                (x + width > room_w - margin and y < margin) or
                (x + width > room_w - margin and y + height > room_h - margin)
            )
            
            return 1.0 if in_corner else 0.0
        
        return 0.0


def example_usage():
    """Example of archetype scoring"""
    from core.furniture import Furniture
    
    manager = LayoutArchetypeManager()
    
    room_config = {
        "room_width": 10,
        "room_height": 8
    }
    
    placed = [
        Furniture(id="bed1", x=4, y=2, width=2, height=1.5, type="bed", rotation=0)
    ]
    
    score = manager.score_candidate_by_archetype(
        "nightstand", 2.0, 2.5, 0.5, 0.5, placed, room_config, "bedroom"
    )
    
    print(f"Archetype match score: {score:.2f}")


if __name__ == "__main__":
    example_usage()


