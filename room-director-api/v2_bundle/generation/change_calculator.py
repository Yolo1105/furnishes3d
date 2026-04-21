"""
Change Calculator - Calculates change cost between layouts.

Phase 3: Computes disruption cost when rearranging existing layouts.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture, FurnitureStatus, Movability, MoveDifficulty, UserSatisfaction
import math


class ChangeCalculator:
    """Calculates change cost between layouts"""
    
    def __init__(self):
        """Initialize change calculator"""
        # Difficulty multipliers
        self.difficulty_multipliers = {
            MoveDifficulty.TRIVIAL: 0.5,
            MoveDifficulty.EASY: 1.0,
            MoveDifficulty.MODERATE: 2.0,
            MoveDifficulty.HARD: 4.0,
            MoveDifficulty.VERY_HARD: 8.0
        }
        
        # Satisfaction penalties
        self.satisfaction_penalties = {
            UserSatisfaction.SATISFIED: 2.0,  # Heavy penalty for moving satisfied items
            UserSatisfaction.NEUTRAL: 1.0,
            UserSatisfaction.UNSATISFIED: 0.5  # Lower penalty for moving unsatisfied items
        }
        
        # Distance multipliers (moving far = harder)
        self.distance_multipliers = {
            "same_room": 1.0,      # Moving within same room
            "nearby": 1.2,          # Moving 1-3 meters
            "far": 1.5,             # Moving 3-5 meters
            "very_far": 2.0         # Moving >5 meters
        }
    
    def calculate_change_cost(
        self,
        old_layout: List[Furniture],
        new_layout: List[Furniture]
    ) -> float:
        """
        Calculate total change cost between two layouts.
        
        Args:
            old_layout: Original layout
            new_layout: Proposed new layout
            
        Returns:
            Total change cost (higher = more disruption)
        """
        old_by_id = {f.id: f for f in old_layout}
        total_cost = 0.0
        
        for new_furn in new_layout:
            if new_furn.id in old_by_id:
                old_furn = old_by_id[new_furn.id]
                
                # Check if item moved
                if self._has_moved(old_furn, new_furn):
                    # Calculate movement cost
                    distance = self._calculate_distance(old_furn, new_furn)
                    rotation_change = abs(new_furn.rotation - old_furn.rotation)
                    
                    # Get difficulty multiplier
                    difficulty_mult = self.difficulty_multipliers.get(
                        new_furn.move_difficulty,
                        self.difficulty_multipliers[MoveDifficulty.MODERATE]
                    )
                    
                    # Get satisfaction penalty
                    satisfaction_penalty = 1.0
                    if new_furn.user_satisfaction:
                        satisfaction_penalty = self.satisfaction_penalties.get(
                            new_furn.user_satisfaction,
                            1.0
                        )
                    
                    # Phase 9: Apply distance multiplier
                    distance_mult = 1.0
                    if distance < 1.0:
                        distance_mult = self.distance_multipliers.get("same_room", 1.0)
                    elif distance < 3.0:
                        distance_mult = self.distance_multipliers.get("nearby", 1.2)
                    elif distance < 5.0:
                        distance_mult = self.distance_multipliers.get("far", 1.5)
                    else:
                        distance_mult = self.distance_multipliers.get("very_far", 2.0)
                    
                    # Calculate cost
                    move_cost = distance * difficulty_mult * satisfaction_penalty * distance_mult
                    rotation_cost = (rotation_change / 90.0) * difficulty_mult * 0.5
                    
                    total_cost += move_cost + rotation_cost
        
        return total_cost
    
    def _has_moved(self, old_furn: Furniture, new_furn: Furniture) -> bool:
        """Check if furniture has moved (position or rotation)"""
        position_threshold = 0.01  # 1cm threshold
        rotation_threshold = 0.1  # 0.1 degree threshold
        
        position_moved = (
            abs(old_furn.x - new_furn.x) >= position_threshold or
            abs(old_furn.y - new_furn.y) >= position_threshold
        )
        
        rotation_moved = abs(old_furn.rotation - new_furn.rotation) >= rotation_threshold
        
        return position_moved or rotation_moved
    
    def _calculate_distance(self, old_furn: Furniture, new_furn: Furniture) -> float:
        """Calculate Euclidean distance between old and new positions"""
        old_center_x = old_furn.x + old_furn.width / 2
        old_center_y = old_furn.y + old_furn.height / 2
        new_center_x = new_furn.x + new_furn.width / 2
        new_center_y = new_furn.y + new_furn.height / 2
        
        return math.sqrt(
            (new_center_x - old_center_x)**2 +
            (new_center_y - old_center_y)**2
        )
    
    def check_locked_constraint(
        self,
        old_layout: List[Furniture],
        new_layout: List[Furniture]
    ) -> Tuple[bool, Optional[str]]:
        """
        Check if any LOCKED items were moved (hard constraint violation).
        
        Returns:
            (violation, reason)
        """
        old_by_id = {f.id: f for f in old_layout}
        
        for new_furn in new_layout:
            if new_furn.id in old_by_id:
                old_furn = old_by_id[new_furn.id]
                
                # Hard constraint: LOCKED items cannot move
                if old_furn.status == FurnitureStatus.LOCKED:
                    if self._has_moved(old_furn, new_furn):
                        return False, f"LOCKED item {new_furn.id} was moved"
        
        return True, None
    
    def calculate_item_change_cost(
        self,
        old_item: Furniture,
        new_item: Furniture
    ) -> float:
        """
        Calculate change cost for a single item.
        
        Useful for ranking which items are most expensive to move.
        """
        if not self._has_moved(old_item, new_item):
            return 0.0
        
        distance = self._calculate_distance(old_item, new_item)
        rotation_change = abs(new_item.rotation - old_item.rotation)
        
        difficulty_mult = self.difficulty_multipliers.get(
            new_item.move_difficulty,
            self.difficulty_multipliers[MoveDifficulty.MODERATE]
        )
        
        satisfaction_penalty = 1.0
        if new_item.user_satisfaction:
            satisfaction_penalty = self.satisfaction_penalties.get(
                new_item.user_satisfaction,
                1.0
            )
        
        move_cost = distance * difficulty_mult * satisfaction_penalty
        rotation_cost = (rotation_change / 90.0) * difficulty_mult * 0.5
        
        return move_cost + rotation_cost
    
    def rank_items_by_change_cost(
        self,
        old_layout: List[Furniture],
        new_layout: List[Furniture]
    ) -> List[Tuple[str, float]]:
        """
        Rank items by their change cost.
        
        Returns:
            List of (item_id, change_cost) tuples, sorted by cost (highest first)
        """
        old_by_id = {f.id: f for f in old_layout}
        costs = []
        
        for new_furn in new_layout:
            if new_furn.id in old_by_id:
                old_furn = old_by_id[new_furn.id]
                cost = self.calculate_item_change_cost(old_furn, new_furn)
                if cost > 0:
                    costs.append((new_furn.id, cost))
        
        # Sort by cost (highest first)
        costs.sort(key=lambda x: x[1], reverse=True)
        
        return costs


def example_usage():
    """Example of change cost calculation"""
    from core.furniture import Furniture, FurnitureStatus, MoveDifficulty, UserSatisfaction
    
    calculator = ChangeCalculator()
    
    # Old layout
    old_layout = [
        Furniture(
            id="bed_1", type="bed", x=3.0, y=2.0, width=2.0, height=1.5, rotation=0,
            status=FurnitureStatus.EXISTING,
            move_difficulty=MoveDifficulty.HARD,
            user_satisfaction=UserSatisfaction.SATISFIED
        ),
        Furniture(
            id="desk_1", type="desk", x=1.0, y=1.0, width=1.2, height=0.6, rotation=0,
            status=FurnitureStatus.EXISTING,
            move_difficulty=MoveDifficulty.MODERATE,
            user_satisfaction=UserSatisfaction.UNSATISFIED
        )
    ]
    
    # New layout (desk moved, bed stays)
    new_layout = [
        Furniture(
            id="bed_1", type="bed", x=3.0, y=2.0, width=2.0, height=1.5, rotation=0,
            status=FurnitureStatus.EXISTING,
            move_difficulty=MoveDifficulty.HARD,
            user_satisfaction=UserSatisfaction.SATISFIED
        ),
        Furniture(
            id="desk_1", type="desk", x=5.0, y=1.0, width=1.2, height=0.6, rotation=0,
            status=FurnitureStatus.EXISTING,
            move_difficulty=MoveDifficulty.MODERATE,
            user_satisfaction=UserSatisfaction.UNSATISFIED
        )
    ]
    
    # Calculate change cost
    total_cost = calculator.calculate_change_cost(old_layout, new_layout)
    print(f"Total change cost: {total_cost:.2f}")
    
    # Check constraints
    is_valid, reason = calculator.check_locked_constraint(old_layout, new_layout)
    print(f"Constraint check: {is_valid}, reason: {reason}")
    
    # Rank by cost
    ranked = calculator.rank_items_by_change_cost(old_layout, new_layout)
    print("\nItems ranked by change cost:")
    for item_id, cost in ranked:
        print(f"  {item_id}: {cost:.2f}")


if __name__ == "__main__":
    example_usage()

