"""Compatibility Checker - Validates mixed layouts"""
from typing import List, Dict, Any, Tuple
from core.furniture import Furniture


class CompatibilityChecker:
    """Checks compatibility of mixed layout elements"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize compatibility checker"""
        self.room_config = room_config
    
    def check_compatibility(
        self,
        layout: List[Furniture]
    ) -> Tuple[bool, List[Dict[str, Any]]]:
        """Check if layout elements are compatible"""
        issues = []
        
        # Check for overlaps
        for i, f1 in enumerate(layout):
            for f2 in layout[i+1:]:
                if self._check_overlap(f1, f2):
                    issues.append({
                        "type": "overlap",
                        "item_id": f1.id,
                        "conflicts_with": f2.id,
                        "reason": f"{f1.type} overlaps with {f2.type}"
                    })
        
        # Check bounds
        for furn in layout:
            if (furn.x < 0 or furn.y < 0 or
                furn.x + furn.width > self.room_config.get("room_width", 10) or
                furn.y + furn.height > self.room_config.get("room_height", 8)):
                issues.append({
                    "type": "out_of_bounds",
                    "item_id": furn.id,
                    "reason": f"{furn.type} is outside room bounds"
                })
        
        return len(issues) == 0, issues
    
    def _check_overlap(self, f1: Furniture, f2: Furniture) -> bool:
        """Check if two furniture items overlap"""
        return not (
            f1.x + f1.width <= f2.x or
            f1.x >= f2.x + f2.width or
            f1.y + f1.height <= f2.y or
            f1.y >= f2.y + f2.height
        )





