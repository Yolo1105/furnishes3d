"""
Furniture Relationships - Models functional relationships between furniture items.

Phase 1: Enables placing related furniture together correctly (desk+chair, bed+nightstands, etc.)
"""

from typing import Dict, List, Optional, Tuple, Any
from enum import Enum
from dataclasses import dataclass, field
from core.furniture import Furniture
import yaml
from pathlib import Path
import math


class RelationshipType(Enum):
    """Types of furniture relationships"""
    PAIRED = "paired"  # Desk + Chair, Table + Chairs
    FACING = "facing"  # Sofa + TV, Sofa + Coffee Table
    FLANKING = "flanking"  # Bed + Nightstands (symmetric)
    GROUPED = "grouped"  # Multiple items in conversation area
    OPPOSING = "opposing"  # Two sofas facing each other
    SURROUNDING = "surrounding"  # Chairs around dining table


class RelativePosition(Enum):
    """Relative position of dependent furniture"""
    IN_FRONT = "in_front"
    BEHIND = "behind"
    LEFT = "left"
    RIGHT = "right"
    SURROUNDING = "surrounding"  # For dining chairs around table
    EITHER = "either"  # Can be left or right (for nightstands)
    OPPOSING = "opposing"  # Opposite side (e.g., sofa facing TV)


@dataclass
class FurnitureRelationship:
    """Defines a relationship between furniture items"""
    primary_type: str  # Anchor furniture
    dependent_type: str  # Dependent furniture
    relationship_type: RelationshipType
    distance_range: Tuple[float, float]  # (min, max) in meters
    relative_position: RelativePosition
    orientation: Optional[str] = None  # "toward_primary", "away", "parallel", "perpendicular"
    count: int = 1  # How many dependents
    symmetric: bool = False  # For flanking relationships
    conditional: bool = False  # Only add if primary exists


class FurnitureRelationshipGraph:
    """Manages furniture relationships and placement logic"""
    
    def __init__(self, relationships_config_path: Optional[str] = None):
        """Initialize with relationships from YAML config"""
        self.relationships: Dict[str, List[FurnitureRelationship]] = {}
        self._load_relationships(relationships_config_path)
    
    def _load_relationships(self, config_path: Optional[str]):
        """Load relationships from YAML configuration"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "furniture_relationships.yaml"
        
        if not Path(config_path).exists():
            # Use default relationships
            self._load_default_relationships()
            return
        
        with open(config_path, 'r', encoding='utf-8') as f:
            config = yaml.safe_load(f)
        
        relationships_list = config.get('relationships', [])
        
        for rel_data in relationships_list:
            rel = FurnitureRelationship(
                primary_type=rel_data['primary'],
                dependent_type=rel_data['dependent'],
                relationship_type=RelationshipType(rel_data['type']),
                distance_range=tuple(rel_data['distance_range']),
                relative_position=RelativePosition(rel_data['relative_position']),
                orientation=rel_data.get('orientation'),
                count=rel_data.get('count', 1),
                symmetric=rel_data.get('symmetric', False),
                conditional=rel_data.get('conditional', False)
            )
            
            if rel.primary_type not in self.relationships:
                self.relationships[rel.primary_type] = []
            self.relationships[rel.primary_type].append(rel)
    
    def _load_default_relationships(self):
        """Load default relationships if YAML doesn't exist"""
        default_rels = [
            FurnitureRelationship(
                primary_type='desk',
                dependent_type='chair',
                relationship_type=RelationshipType.PAIRED,
                distance_range=(0.4, 0.6),
                relative_position=RelativePosition.IN_FRONT,
                orientation='toward_primary',
                count=1
            ),
            FurnitureRelationship(
                primary_type='bed',
                dependent_type='nightstand',
                relationship_type=RelationshipType.FLANKING,
                distance_range=(0.0, 0.2),
                relative_position=RelativePosition.EITHER,
                orientation='parallel',
                count=1,
                symmetric=True
            ),
            FurnitureRelationship(
                primary_type='sofa',
                dependent_type='coffee_table',
                relationship_type=RelationshipType.FACING,
                distance_range=(0.4, 0.8),
                relative_position=RelativePosition.IN_FRONT,
                orientation='toward_primary',
                count=1
            ),
            FurnitureRelationship(
                primary_type='tv_stand',
                dependent_type='sofa',
                relationship_type=RelationshipType.FACING,
                distance_range=(2.0, 3.0),
                relative_position=RelativePosition.OPPOSING,
                orientation='toward_primary',
                count=1
            ),
            FurnitureRelationship(
                primary_type='table',
                dependent_type='chair',
                relationship_type=RelationshipType.SURROUNDING,
                distance_range=(0.6, 0.8),
                relative_position=RelativePosition.SURROUNDING,
                orientation='toward_primary',
                count=4
            ),
        ]
        
        for rel in default_rels:
            if rel.primary_type not in self.relationships:
                self.relationships[rel.primary_type] = []
            self.relationships[rel.primary_type].append(rel)
    
    def get_dependents(self, primary_type: str) -> List[FurnitureRelationship]:
        """Get all dependent furniture for a primary type"""
        return self.relationships.get(primary_type, [])
    
    def calculate_dependent_position(
        self,
        primary: Furniture,
        relationship: FurnitureRelationship,
        room_config: Dict[str, Any]
    ) -> List[Tuple[float, float, float]]:
        """
        Calculate position(s) for dependent furniture based on primary position.
        
        Returns:
            List of (x, y, rotation) tuples for dependent furniture
        """
        room_w = room_config.get("room_width", 10)
        room_h = room_config.get("room_height", 10)
        
        primary_center_x = primary.x + primary.width / 2
        primary_center_y = primary.y + primary.height / 2
        
        positions = []
        
        if relationship.relationship_type == RelationshipType.PAIRED:
            # Place in front of primary
            if relationship.relative_position == RelativePosition.IN_FRONT:
                # Determine front based on rotation
                if primary.rotation == 0:  # Facing up
                    x = primary.x + (primary.width - 0.5) / 2  # Center on primary width
                    y = primary.y + primary.height + relationship.distance_range[0]
                    rotation = 0
                elif primary.rotation == 90:  # Facing right
                    x = primary.x + primary.width + relationship.distance_range[0]
                    y = primary.y + (primary.height - 0.5) / 2
                    rotation = 90
                elif primary.rotation == 180:  # Facing down
                    x = primary.x + (primary.width - 0.5) / 2
                    y = primary.y - relationship.distance_range[0] - 0.5
                    rotation = 180
                else:  # 270, facing left
                    x = primary.x - relationship.distance_range[0] - 0.5
                    y = primary.y + (primary.height - 0.5) / 2
                    rotation = 270
                
                # Ensure in bounds
                x = max(0.1, min(x, room_w - 0.6))
                y = max(0.1, min(y, room_h - 0.6))
                
                positions.append((x, y, rotation))
        
        elif relationship.relationship_type == RelationshipType.FLANKING:
            # Place on sides (left/right)
            if relationship.symmetric and relationship.count == 2:
                # Two symmetric items
                left_x = primary.x - relationship.distance_range[0] - 0.5
                right_x = primary.x + primary.width + relationship.distance_range[0]
                y = primary.y + (primary.height - 0.5) / 2
                
                # Ensure in bounds
                left_x = max(0.1, left_x)
                right_x = min(right_x, room_w - 0.6)
                y = max(0.1, min(y, room_h - 0.6))
                
                positions.append((left_x, y, primary.rotation))
                positions.append((right_x, y, primary.rotation))
            else:
                # Single item on accessible side
                # Choose side with more space
                left_space = primary.x
                right_space = room_w - (primary.x + primary.width)
                
                if left_space >= right_space and left_space >= 0.6:
                    x = primary.x - relationship.distance_range[0] - 0.5
                else:
                    x = primary.x + primary.width + relationship.distance_range[0]
                
                y = primary.y + (primary.height - 0.5) / 2
                x = max(0.1, min(x, room_w - 0.6))
                y = max(0.1, min(y, room_h - 0.6))
                
                positions.append((x, y, primary.rotation))
        
        elif relationship.relationship_type == RelationshipType.FACING:
            # Place facing primary (for coffee table, TV viewing)
            if relationship.relative_position == RelativePosition.IN_FRONT:
                # Similar to PAIRED but different distance
                distance = (relationship.distance_range[0] + relationship.distance_range[1]) / 2
                
                if primary.rotation == 0:
                    x = primary.x + (primary.width - 1.0) / 2  # Approximate table width
                    y = primary.y + primary.height + distance
                    rotation = 0
                elif primary.rotation == 90:
                    x = primary.x + primary.width + distance
                    y = primary.y + (primary.height - 1.0) / 2
                    rotation = 90
                elif primary.rotation == 180:
                    x = primary.x + (primary.width - 1.0) / 2
                    y = primary.y - distance - 1.0
                    rotation = 180
                else:
                    x = primary.x - distance - 1.0
                    y = primary.y + (primary.height - 1.0) / 2
                    rotation = 270
                
                x = max(0.1, min(x, room_w - 1.1))
                y = max(0.1, min(y, room_h - 1.1))
                
                positions.append((x, y, rotation))
        
        elif relationship.relationship_type == RelationshipType.SURROUNDING:
            # Place around primary (dining chairs around table)
            count = relationship.count
            distance = (relationship.distance_range[0] + relationship.distance_range[1]) / 2
            
            # Place chairs around table
            angle_step = 360 / count
            for i in range(count):
                angle = i * angle_step
                rad = math.radians(angle)
                
                # Calculate position around table center
                x = primary_center_x + math.cos(rad) * (primary.width / 2 + distance) - 0.25
                y = primary_center_y + math.sin(rad) * (primary.height / 2 + distance) - 0.25
                
                # Rotation faces toward table center
                rotation = (angle + 180) % 360
                
                # Snap rotation to 90-degree increments
                rotation = round(rotation / 90) * 90
                
                x = max(0.1, min(x, room_w - 0.6))
                y = max(0.1, min(y, room_h - 0.6))
                
                positions.append((x, y, rotation))
        
        return positions
    
    def should_place_together(self, primary_type: str, dependent_type: str) -> bool:
        """Check if dependent should be placed immediately after primary"""
        dependents = self.get_dependents(primary_type)
        return any(d.dependent_type == dependent_type for d in dependents)


def example_usage():
    """Example of furniture relationship usage"""
    from core.furniture import Furniture
    
    graph = FurnitureRelationshipGraph()
    
    # Place a desk
    desk = Furniture(
        id="desk_1",
        x=2.0, y=1.5,
        width=1.2, height=0.6,
        type="desk",
        rotation=0
    )
    
    # Get chair position
    relationships = graph.get_dependents("desk")
    if relationships:
        rel = relationships[0]  # Desk + Chair relationship
        room_config = {"room_width": 10, "room_height": 8}
        positions = graph.calculate_dependent_position(desk, rel, room_config)
        
        print(f"Desk at: ({desk.x}, {desk.y})")
        for pos in positions:
            print(f"Chair position: ({pos[0]:.2f}, {pos[1]:.2f}), rotation: {pos[2]}°")


if __name__ == "__main__":
    example_usage()


