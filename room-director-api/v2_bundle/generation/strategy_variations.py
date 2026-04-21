"""Strategy Variations - Defines variation strategies for alternative layouts"""
from enum import Enum
from typing import Dict, Any, List


class VariationStrategy(Enum):
    """Layout variation strategies"""
    ANCHOR_VARIATION = "anchor_variation"
    STYLE_VARIATION = "style_variation"
    PRIORITY_VARIATION = "priority_variation"
    ARCHETYPE_VARIATION = "archetype_variation"


class StrategyVariations:
    """Manages variation strategies"""
    
    @staticmethod
    def get_strategy_parameters(strategy: VariationStrategy) -> Dict[str, Any]:
        """Get parameters for a variation strategy"""
        if strategy == VariationStrategy.ANCHOR_VARIATION:
            return {
                "description": "Different anchor positions",
                "modify_weights": {"anchor_bonus": 0.8}
            }
        elif strategy == VariationStrategy.STYLE_VARIATION:
            return {
                "description": "Different style (cozy vs open)",
                "modify_weights": {"spacing_preference": "closer"}
            }
        elif strategy == VariationStrategy.PRIORITY_VARIATION:
            return {
                "description": "Different optimization priorities",
                "modify_weights": {"light_access": 0.25, "space_efficiency": 0.10}
            }
        elif strategy == VariationStrategy.ARCHETYPE_VARIATION:
            return {
                "description": "Different layout patterns",
                "modify_weights": {"archetype_bonus": 0.5}
            }
        return {}





