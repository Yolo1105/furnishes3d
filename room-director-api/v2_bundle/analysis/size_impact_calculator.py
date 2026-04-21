"""Size Impact Calculator - Calculates impact of size changes"""
from typing import Dict, List, Any, Tuple
from core.furniture import Furniture
from evaluation.layout_evaluator import LayoutEvaluator
import copy


class SizeImpactCalculator:
    """Calculates impact of furniture size changes"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize size impact calculator"""
        self.room_config = room_config
        self.evaluator = LayoutEvaluator(room_config)
    
    def calculate_size_impact(
        self,
        current_layout: List[Furniture],
        item_id: str,
        new_width: float,
        new_height: float
    ) -> Dict[str, Any]:
        """Calculate impact of changing item size"""
        # Find item
        item = next((f for f in current_layout if f.id == item_id), None)
        if not item:
            return {"error": f"Item {item_id} not found"}
        
        # Calculate space change
        old_area = item.width * item.height
        new_area = new_width * new_height
        area_change = new_area - old_area
        
        # Create modified layout
        modified_layout = copy.deepcopy(current_layout)
        modified_item = next((f for f in modified_layout if f.id == item_id), None)
        if modified_item:
            modified_item.width = new_width
            modified_item.height = new_height
        
        # Check for conflicts
        affected_items = []
        for other in modified_layout:
            if other.id != item_id:
                if self._check_overlap(modified_item, other):
                    affected_items.append({
                        "item_id": other.id,
                        "item_type": other.type,
                        "action_required": "move"
                    })
        
        # Evaluate layouts
        current_report = self.evaluator.evaluate(current_layout)
        modified_report = self.evaluator.evaluate(modified_layout)
        
        return {
            "area_change": area_change,
            "affected_items": affected_items,
            "minimum_changes_required": len(affected_items),
            "current_score": current_report.overall_score,
            "modified_score": modified_report.overall_score,
            "score_change": modified_report.overall_score - current_report.overall_score
        }
    
    def _check_overlap(self, f1: Furniture, f2: Furniture) -> bool:
        """Check overlap"""
        return not (
            f1.x + f1.width <= f2.x or
            f1.x >= f2.x + f2.width or
            f1.y + f1.height <= f2.y or
            f1.y >= f2.y + f2.height
        )





