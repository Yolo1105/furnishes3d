"""Layout Mixer - Combines elements from different layouts"""
from typing import List, Dict, Any, Optional, Tuple
from core.furniture import Furniture
from comparison.compatibility_checker import CompatibilityChecker
import copy


class LayoutMixer:
    """Mixes elements from different layouts"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize layout mixer"""
        self.room_config = room_config
        self.compatibility_checker = CompatibilityChecker(room_config)
    
    def mix_layouts(
        self,
        layouts: List[List[Furniture]],
        selections: Dict[str, str]  # item_id -> layout_index
    ) -> Tuple[Optional[List[Furniture]], Dict[str, Any]]:
        """Mix elements from different layouts"""
        mixed_layout = []
        conflicts = []
        
        # Build mixed layout from selections
        for item_id, layout_idx in selections.items():
            if layout_idx < len(layouts):
                source_layout = layouts[layout_idx]
                item = next((f for f in source_layout if f.id == item_id), None)
                if item:
                    mixed_layout.append(copy.deepcopy(item))
        
        # Check compatibility
        is_compatible, compatibility_issues = self.compatibility_checker.check_compatibility(mixed_layout)
        
        if not is_compatible:
            # Try to resolve conflicts
            resolved_layout, resolution_metadata = self._resolve_conflicts(mixed_layout, compatibility_issues)
            return resolved_layout, {
                "conflicts": compatibility_issues,
                "resolved": resolution_metadata
            }
        
        return mixed_layout, {"conflicts": [], "resolved": {}}
    
    def _resolve_conflicts(
        self,
        layout: List[Furniture],
        conflicts: List[Dict[str, Any]]
    ) -> Tuple[List[Furniture], Dict[str, Any]]:
        """Resolve conflicts in mixed layout"""
        resolved_layout = copy.deepcopy(layout)
        resolution_metadata = {
            "items_adjusted": [],
            "items_removed": []
        }
        
        for conflict in conflicts:
            if conflict["type"] == "overlap":
                # Move one of the conflicting items
                item_id = conflict.get("item_id")
                if item_id:
                    item = next((f for f in resolved_layout if f.id == item_id), None)
                    if item:
                        # Find nearby valid position
                        new_pos = self._find_nearby_valid_position(item, resolved_layout)
                        if new_pos:
                            item.x, item.y = new_pos
                            resolution_metadata["items_adjusted"].append(item_id)
                        else:
                            # Remove if can't find position
                            resolved_layout = [f for f in resolved_layout if f.id != item_id]
                            resolution_metadata["items_removed"].append(item_id)
        
        return resolved_layout, resolution_metadata
    
    def _find_nearby_valid_position(
        self,
        furniture: Furniture,
        layout: List[Furniture]
    ) -> Optional[Tuple[float, float]]:
        """Find nearby valid position"""
        # Try positions around current location
        for dx in [0.5, 1.0, 1.5, -0.5, -1.0, -1.5]:
            for dy in [0.5, 1.0, 1.5, -0.5, -1.0, -1.5]:
                new_x = furniture.x + dx
                new_y = furniture.y + dy
                
                if (0 <= new_x <= self.room_config["room_width"] - furniture.width and
                    0 <= new_y <= self.room_config["room_height"] - furniture.height):
                    # Check overlap
                    test_furn = Furniture(
                        id="test",
                        x=new_x, y=new_y,
                        width=furniture.width, height=furniture.height,
                        type=furniture.type, rotation=furniture.rotation
                    )
                    
                    if not any(
                        not (test_furn.x + test_furn.width <= f.x or
                             test_furn.x >= f.x + f.width or
                             test_furn.y + test_furn.height <= f.y or
                             test_furn.y >= f.y + f.height)
                        for f in layout if f.id != furniture.id
                    ):
                        return (new_x, new_y)
        
        return None





