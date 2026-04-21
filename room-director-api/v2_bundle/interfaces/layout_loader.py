"""
Layout Loader - Loads existing layouts from JSON/YAML with status annotations.

Phase 1: Enables system to accept and understand existing furniture arrangements.
"""

import json
import yaml
from typing import List, Dict, Any, Optional
from pathlib import Path
from core.furniture import Furniture, FurnitureStatus, Movability, MoveDifficulty, UserSatisfaction


class LayoutLoader:
    """Loads existing layouts with status annotations"""
    
    @staticmethod
    def load_from_json(file_path: str) -> List[Furniture]:
        """
        Load layout from JSON file.
        
        Expected format:
        {
            "furniture": [
                {
                    "id": "bed_1",
                    "type": "bed",
                    "x": 2.0,
                    "y": 1.5,
                    "width": 2.0,
                    "height": 1.5,
                    "rotation": 0,
                    "status": "existing",
                    "movability": "prefer_stay",
                    "move_difficulty": "hard",
                    "user_satisfaction": "satisfied"
                },
                ...
            ]
        }
        """
        with open(file_path, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        furniture_list = []
        furniture_data = data.get("furniture", data)  # Support both formats
        
        if isinstance(furniture_data, list):
            for item_data in furniture_data:
                furniture = LayoutLoader._parse_furniture_item(item_data)
                furniture_list.append(furniture)
        elif isinstance(furniture_data, dict):
            # Single item
            furniture = LayoutLoader._parse_furniture_item(furniture_data)
            furniture_list.append(furniture)
        
        return furniture_list
    
    @staticmethod
    def load_from_yaml(file_path: str) -> List[Furniture]:
        """Load layout from YAML file"""
        with open(file_path, 'r', encoding='utf-8') as f:
            data = yaml.safe_load(f)
        
        furniture_list = []
        furniture_data = data.get("furniture", data)
        
        if isinstance(furniture_data, list):
            for item_data in furniture_data:
                furniture = LayoutLoader._parse_furniture_item(item_data)
                furniture_list.append(furniture)
        elif isinstance(furniture_data, dict):
            furniture = LayoutLoader._parse_furniture_item(furniture_data)
            furniture_list.append(furniture)
        
        return furniture_list
    
    @staticmethod
    def _parse_furniture_item(item_data: Dict[str, Any]) -> Furniture:
        """Parse a single furniture item from dict"""
        # Required fields
        furniture = Furniture(
            id=item_data.get("id", f"{item_data.get('type', 'unknown')}_{hash(str(item_data))}"),
            x=float(item_data["x"]),
            y=float(item_data["y"]),
            width=float(item_data["width"]),
            height=float(item_data["height"]),
            type=item_data["type"],
            rotation=float(item_data.get("rotation", 0))
        )
        
        # Status fields (Phase 1)
        if "status" in item_data:
            furniture.status = FurnitureStatus(item_data["status"])
        
        if "movability" in item_data:
            furniture.movability = Movability(item_data["movability"])
        
        if "move_difficulty" in item_data:
            furniture.move_difficulty = MoveDifficulty(item_data["move_difficulty"])
        
        if "user_satisfaction" in item_data:
            furniture.user_satisfaction = UserSatisfaction(item_data["user_satisfaction"])
        
        if "replacement_target" in item_data:
            furniture.replacement_target = item_data["replacement_target"]
        
        return furniture
    
    @staticmethod
    def validate_layout(furniture_list: List[Furniture], room_config: Dict[str, Any]) -> tuple[bool, List[str]]:
        """
        Validate layout state consistency.
        
        Returns:
            (is_valid, list_of_issues)
        """
        issues = []
        room_w = room_config.get("room_width", 10)
        room_h = room_config.get("room_height", 8)
        
        # Check for overlaps
        for i, f1 in enumerate(furniture_list):
            for j, f2 in enumerate(furniture_list[i+1:], start=i+1):
                if LayoutLoader._check_overlap(f1, f2):
                    issues.append(f"Furniture {f1.id} overlaps with {f2.id}")
            
            # Check bounds
            if f1.x < 0 or f1.y < 0:
                issues.append(f"Furniture {f1.id} is outside room bounds (negative position)")
            
            if f1.x + f1.width > room_w or f1.y + f1.height > room_h:
                issues.append(f"Furniture {f1.id} extends beyond room bounds")
            
            # Check status consistency
            if f1.status == FurnitureStatus.LOCKED and f1.movability != Movability.FIXED:
                issues.append(f"Furniture {f1.id} is LOCKED but movability is not FIXED")
            
            if f1.status == FurnitureStatus.MUST_MOVE and f1.movability != Movability.MUST_MOVE:
                issues.append(f"Furniture {f1.id} is MUST_MOVE but movability doesn't match")
            
            if f1.status == FurnitureStatus.REPLACING and f1.replacement_target is None:
                issues.append(f"Furniture {f1.id} is REPLACING but no replacement_target specified")
        
        return len(issues) == 0, issues
    
    @staticmethod
    def _check_overlap(f1: Furniture, f2: Furniture) -> bool:
        """Check if two furniture items overlap"""
        return not (
            f1.x + f1.width <= f2.x or
            f2.x + f2.width <= f1.x or
            f1.y + f1.height <= f2.y or
            f2.y + f2.height <= f1.y
        )
    
    @staticmethod
    def convert_to_internal_format(furniture_list: List[Furniture]) -> Dict[str, Any]:
        """
        Convert loaded layout to internal format for generator.
        
        Returns:
            {
                "existing_items": List[Furniture],  # LOCKED and EXISTING items
                "must_move_items": List[Furniture],  # MUST_MOVE items
                "new_items": List[Furniture],  # NEW items
                "removing_items": List[str],  # IDs of items being removed
                "replacing_items": List[Dict]  # Items being replaced
            }
        """
        existing_items = []
        must_move_items = []
        new_items = []
        removing_items = []
        replacing_items = []
        
        for furniture in furniture_list:
            if furniture.status == FurnitureStatus.LOCKED:
                existing_items.append(furniture)
            elif furniture.status == FurnitureStatus.EXISTING:
                existing_items.append(furniture)
            elif furniture.status == FurnitureStatus.MUST_MOVE:
                must_move_items.append(furniture)
            elif furniture.status == FurnitureStatus.NEW:
                new_items.append(furniture)
            elif furniture.status == FurnitureStatus.REMOVING:
                removing_items.append(furniture.id)
            elif furniture.status == FurnitureStatus.REPLACING:
                replacing_items.append({
                    "old_item": furniture,
                    "new_spec": furniture.replacement_target
                })
        
        return {
            "existing_items": existing_items,
            "must_move_items": must_move_items,
            "new_items": new_items,
            "removing_items": removing_items,
            "replacing_items": replacing_items
        }


def example_usage():
    """Example of loading an existing layout"""
    # Create example layout data
    layout_data = {
        "furniture": [
            {
                "id": "bed_1",
                "type": "bed",
                "x": 3.0,
                "y": 2.0,
                "width": 2.0,
                "height": 1.5,
                "rotation": 0,
                "status": "existing",
                "movability": "prefer_stay",
                "move_difficulty": "hard",
                "user_satisfaction": "satisfied"
            },
            {
                "id": "desk_1",
                "type": "desk",
                "x": 1.0,
                "y": 1.0,
                "width": 1.2,
                "height": 0.6,
                "rotation": 0,
                "status": "must_move",
                "movability": "must_move",
                "move_difficulty": "moderate",
                "user_satisfaction": "unsatisfied"
            }
        ]
    }
    
    # Save to file
    import tempfile
    with tempfile.NamedTemporaryFile(mode='w', suffix='.json', delete=False) as f:
        json.dump(layout_data, f, indent=2)
        temp_path = f.name
    
    # Load it
    furniture_list = LayoutLoader.load_from_json(temp_path)
    
    print(f"Loaded {len(furniture_list)} furniture items")
    for f in furniture_list:
        print(f"  {f.id}: {f.type} at ({f.x}, {f.y}), status: {f.status.value}")
    
    # Validate
    room_config = {"room_width": 10, "room_height": 8}
    is_valid, issues = LayoutLoader.validate_layout(furniture_list, room_config)
    print(f"\nLayout valid: {is_valid}")
    if issues:
        for issue in issues:
            print(f"  - {issue}")
    
    # Convert to internal format
    internal = LayoutLoader.convert_to_internal_format(furniture_list)
    print(f"\nInternal format:")
    print(f"  Existing: {len(internal['existing_items'])}")
    print(f"  Must move: {len(internal['must_move_items'])}")
    print(f"  New: {len(internal['new_items'])}")


if __name__ == "__main__":
    example_usage()





