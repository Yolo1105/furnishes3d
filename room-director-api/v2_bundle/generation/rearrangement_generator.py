"""
Rearrangement Generator - Specialized generator for rearrangement scenarios.

Phase 3: Optimizes for minimal disruption when rearranging existing layouts.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture, FurnitureStatus, Movability, UserSatisfaction
from generation.sequential_wfc_generator import SequentialWFCGenerator
from generation.change_calculator import ChangeCalculator
from evaluation.layout_evaluator import LayoutEvaluator
import copy


class RearrangementGenerator:
    """Specialized generator for rearrangement scenarios"""
    
    def __init__(
        self,
        room_config: Dict[str, Any],
        generation_plan: List[Dict[str, Any]],
        existing_layout: List[Furniture],
        change_minimization_weight: float = 1.0
    ):
        """
        Initialize rearrangement generator.
        
        Args:
            room_config: Room configuration
            generation_plan: Furniture to place/move
            existing_layout: Current layout with status annotations
            change_minimization_weight: Weight for change minimization (higher = prefer less change)
        """
        self.room_config = room_config
        self.generation_plan = generation_plan
        self.existing_layout = existing_layout
        self.change_minimization_weight = change_minimization_weight
        self.change_calculator = ChangeCalculator()
        self.evaluator = LayoutEvaluator(room_config)
    
    def rearrange(
        self,
        target_improvement: Optional[float] = None,
        max_change_cost: Optional[float] = None
    ) -> Tuple[List[Furniture], Dict[str, Any]]:
        """
        Rearrange layout with change minimization.
        
        Args:
            target_improvement: Target score improvement (optional)
            max_change_cost: Maximum allowed change cost (optional)
            
        Returns:
            (new_layout, metadata)
        """
        # Evaluate current layout
        current_report = self.evaluator.evaluate(self.existing_layout)
        current_score = current_report.overall_score
        
        # Create generator with existing layout
        generator = SequentialWFCGenerator(
            room_config=self.room_config,
            generation_plan=self.generation_plan
        )
        generator.change_minimization_weight = self.change_minimization_weight
        
        # Generate new layout
        new_layout = generator.generate(
            furniture_plan=self.generation_plan,
            existing_layout=self.existing_layout,
            visualize_steps=False
        )
        
        if not new_layout:
            return self.existing_layout, {"error": "Generation failed"}
        
        # Evaluate new layout
        new_report = self.evaluator.evaluate(new_layout)
        new_score = new_report.overall_score
        
        # Calculate change cost
        change_cost = self.change_calculator.calculate_change_cost(
            self.existing_layout,
            new_layout
        )
        
        # Check constraints
        is_valid, reason = self.change_calculator.check_locked_constraint(
            self.existing_layout,
            new_layout
        )
        
        if not is_valid:
            return self.existing_layout, {
                "error": f"Constraint violation: {reason}",
                "change_cost": change_cost
            }
        
        # Check if improvement meets target
        improvement = new_score - current_score
        if target_improvement and improvement < target_improvement:
            return self.existing_layout, {
                "error": f"Insufficient improvement: {improvement:.1f} < {target_improvement:.1f}",
                "improvement": improvement,
                "change_cost": change_cost
            }
        
        # Check if change cost exceeds limit
        if max_change_cost and change_cost > max_change_cost:
            return self.existing_layout, {
                "error": f"Change cost too high: {change_cost:.2f} > {max_change_cost:.2f}",
                "change_cost": change_cost,
                "improvement": improvement
            }
        
        metadata = {
            "current_score": current_score,
            "new_score": new_score,
            "improvement": improvement,
            "change_cost": change_cost,
            "items_moved": self._count_moved_items(self.existing_layout, new_layout)
        }
        
        return new_layout, metadata
    
    def _count_moved_items(
        self,
        old_layout: List[Furniture],
        new_layout: List[Furniture]
    ) -> int:
        """Count how many items moved"""
        old_by_id = {f.id: f for f in old_layout}
        moved_count = 0
        
        for new_furn in new_layout:
            if new_furn.id in old_by_id:
                old_furn = old_by_id[new_furn.id]
                if self.change_calculator._has_moved(old_furn, new_furn):
                    moved_count += 1
        
        return moved_count
    
    def find_minimal_change_improvement(
        self,
        target_improvement: float = 5.0
    ) -> Tuple[List[Furniture], Dict[str, Any]]:
        """
        Find the minimal change that achieves target improvement.
        
        Uses iterative approach: try with low change weight, increase if needed.
        """
        # Start with high change minimization weight
        weights_to_try = [2.0, 1.0, 0.5, 0.0]
        
        for weight in weights_to_try:
            self.change_minimization_weight = weight
            
            new_layout, metadata = self.rearrange(
                target_improvement=target_improvement
            )
            
            if "error" not in metadata:
                # Success
                metadata["change_minimization_weight_used"] = weight
                return new_layout, metadata
        
        # If all failed, return original
        return self.existing_layout, {
            "error": "Could not achieve target improvement with any change weight",
            "target_improvement": target_improvement
        }


def example_usage():
    """Example of rearrangement"""
    from core.furniture import Furniture, FurnitureStatus, MoveDifficulty, UserSatisfaction
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "doors": [[0, 0, 1, 2]],
        "windows": [[2, 7, 2, 1]]
    }
    
    existing_layout = [
        Furniture(
            id="desk_1", type="desk", x=1.0, y=1.0, width=1.2, height=0.6, rotation=0,
            status=FurnitureStatus.EXISTING,
            move_difficulty=MoveDifficulty.MODERATE,
            user_satisfaction=UserSatisfaction.UNSATISFIED
        ),
        Furniture(
            id="bed_1", type="bed", x=3.0, y=2.0, width=2.0, height=1.5, rotation=0,
            status=FurnitureStatus.EXISTING,
            move_difficulty=MoveDifficulty.HARD,
            user_satisfaction=UserSatisfaction.SATISFIED
        )
    ]
    
    generation_plan = [
        {"type": "desk", "count": 1}  # Relocate desk
    ]
    
    generator = RearrangementGenerator(
        room_config=room_config,
        generation_plan=generation_plan,
        existing_layout=existing_layout,
        change_minimization_weight=1.0
    )
    
    new_layout, metadata = generator.rearrange()
    
    print(f"Rearrangement result:")
    print(f"  Improvement: {metadata.get('improvement', 0):.1f} points")
    print(f"  Change cost: {metadata.get('change_cost', 0):.2f}")
    print(f"  Items moved: {metadata.get('items_moved', 0)}")


if __name__ == "__main__":
    example_usage()





