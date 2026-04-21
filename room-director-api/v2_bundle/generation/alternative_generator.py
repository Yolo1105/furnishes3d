"""
Alternative Generator - Generates multiple layout options with different priorities.

Phase 10: Produces intentionally different layouts for user choice.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture
from generation.sequential_wfc_generator import SequentialWFCGenerator
from core.config_loader import ConfigLoader
from comparison.layout_comparator import LayoutComparator


class AlternativeGenerator:
    """Generates alternative layouts with different priorities"""
    
    def __init__(self, room_config: Dict[str, Any], generation_plan: List[Dict[str, Any]]):
        """Initialize with room config and generation plan"""
        self.room_config = room_config
        self.generation_plan = generation_plan
    
    def generate_alternatives(
        self,
        num_alternatives: int = 3,
        strategies: Optional[List[str]] = None
    ) -> List[Dict[str, Any]]:
        """
        Generate multiple layout alternatives.
        
        Args:
            num_alternatives: Number of alternatives to generate
            strategies: List of strategies (e.g., ["open_space", "storage", "cozy"])
        
        Returns:
            List of layout results with explanations
        """
        if strategies is None:
            strategies = ["open_space", "storage_access", "cozy"]
        
        alternatives = []
        
        for i, strategy in enumerate(strategies[:num_alternatives]):
            generator = SequentialWFCGenerator(
                room_config=self.room_config,
                generation_plan=self.generation_plan
            )
            
            # Modify generator weights based on strategy
            self._apply_strategy(generator, strategy)
            
            # Generate layout
            layout = generator.generate(
                furniture_plan=self.generation_plan,
                visualize_steps=False
            )
            
            if layout:
                explanation = self._generate_strategy_explanation(strategy, generator)
                
                alternatives.append({
                    "layout": layout,
                    "strategy": strategy,
                    "explanation": explanation,
                    "generator": generator
                })
        
        return alternatives
    
    def _apply_strategy(self, generator: SequentialWFCGenerator, strategy: str):
        """Apply strategy by modifying generator weights"""
        if strategy == "open_space":
            # Prioritize breathing room and traffic flow
            generator.aesthetic_scorer._weight_breathing_room = 0.4
            generator._w_prob = 0.7  # Higher zone probability weight
            generator.traffic_flow_analyzer.traffic_paths[0].importance = 1.0
        
        elif strategy == "storage_access":
            # Prioritize storage and accessibility
            generator._w_rule = 1.2  # Higher rule weight
            # Place storage furniture first
        
        elif strategy == "cozy":
            # Prioritize grouping and aesthetic
            generator.aesthetic_scorer._weight_balance = 0.3
            generator.aesthetic_scorer._weight_symmetry = 0.3
            # Reduce spacing requirements
    
    def _generate_strategy_explanation(self, strategy: str, generator: SequentialWFCGenerator) -> str:
        """Generate explanation for a strategy"""
        explanations = {
            "open_space": "This layout prioritizes open space and clear traffic flow. Furniture is arranged to maximize breathing room in the center.",
            "storage_access": "This layout prioritizes storage access and functionality. Storage furniture is placed for easy access.",
            "cozy": "This layout creates a cozy, grouped arrangement. Furniture is arranged for intimate conversation areas.",
            "light_optimized": "This layout prioritizes natural light. Activity furniture is placed near windows.",
            "aesthetic": "This layout prioritizes aesthetic balance and symmetry. Furniture is arranged for visual harmony."
        }
        
        return explanations.get(strategy, f"Layout generated using {strategy} strategy.")
    
    def compare_alternatives(self, alternatives: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Compare alternatives and highlight differences.
        
        Now uses LayoutComparator for comprehensive comparison.
        """
        if len(alternatives) < 2:
            return {}
        
        # Extract layouts and names
        layouts = [alt["layout"] for alt in alternatives]
        layout_names = [alt["strategy"] for alt in alternatives]
        
        # Use LayoutComparator for comprehensive comparison
        comparator = LayoutComparator(self.room_config)
        comparison_result = comparator.compare_layouts(layouts, layout_names)
        
        # Add strategy-specific information
        comparison_result["strategies"] = layout_names
        comparison_result["strategy_explanations"] = {
            alt["strategy"]: alt.get("explanation", "")
            for alt in alternatives
        }
        
        # Enhance differences with strategy context
        if "differences" in comparison_result:
            for diff in comparison_result["differences"]:
                layout_idx = diff.get("layout_index", 0)
                if layout_idx < len(layout_names):
                    diff["strategy"] = layout_names[layout_idx]
        
        return comparison_result


def example_usage():
    """Example of alternative generation"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "room_type": "bedroom"
    }
    
    generation_plan = [
        {"type": "bed", "count": 1},
        {"type": "nightstand", "count": 2},
        {"type": "wardrobe", "count": 1}
    ]
    
    generator = AlternativeGenerator(room_config, generation_plan)
    alternatives = generator.generate_alternatives(num_alternatives=3)
    
    print(f"Generated {len(alternatives)} alternatives:")
    for alt in alternatives:
        print(f"\n{alt['strategy']}:")
        print(f"  {alt['explanation']}")


if __name__ == "__main__":
    example_usage()



