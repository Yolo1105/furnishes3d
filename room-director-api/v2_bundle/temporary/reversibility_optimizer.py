"""Reversibility Optimizer - Optimizes for easy-to-undo changes"""
from typing import List, Dict, Any
from core.furniture import Furniture, MoveDifficulty
from generation.change_calculator import ChangeCalculator


class ReversibilityOptimizer:
    """Optimizes for easy physical reversal"""
    
    def __init__(self):
        """Initialize reversibility optimizer"""
        self.change_calculator = ChangeCalculator()
    
    def score_reversibility(
        self,
        old_layout: List[Furniture],
        new_layout: List[Furniture]
    ) -> float:
        """Score how reversible a change is (higher = easier to reverse)"""
        # Prefer changes that are easy to undo
        # Lower change cost = easier to reverse
        
        change_cost = self.change_calculator.calculate_change_cost(old_layout, new_layout)
        
        # Invert cost for reversibility score (lower cost = higher reversibility)
        max_reasonable_cost = 20.0  # Threshold
        reversibility = max(0.0, 1.0 - (change_cost / max_reasonable_cost))
        
        return reversibility
    
    def prefer_easy_changes(
        self,
        changes: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Filter changes to prefer easy-to-reverse ones"""
        # Sort by difficulty (trivial first)
        difficulty_order = {
            MoveDifficulty.TRIVIAL: 0,
            MoveDifficulty.EASY: 1,
            MoveDifficulty.MODERATE: 2,
            MoveDifficulty.HARD: 3,
            MoveDifficulty.VERY_HARD: 4
        }
        
        # This would need item difficulty info in changes
        # For now, return as-is
        return changes





