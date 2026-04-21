"""
Optimization Objectives - Named optimization goals with configurable weights.

Enables users to optimize for specific goals like "spacious", "natural light", etc.
"""

from typing import Dict, List, Optional, Any
from dataclasses import dataclass
from pathlib import Path
import yaml


@dataclass
class OptimizationObjective:
    """A named optimization objective"""
    name: str
    description: str
    dimension_weights: Dict[str, float]
    focus_areas: List[str] = None


class OptimizationObjectivesManager:
    """Manages optimization objectives and their weight configurations"""
    
    def __init__(self, config_path: Optional[str] = None):
        """Initialize with objectives configuration"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "optimization_objectives.yaml"
        
        self.config_path = config_path
        self.objectives: Dict[str, OptimizationObjective] = {}
        self._load_objectives()
    
    def _load_objectives(self):
        """Load objectives from YAML configuration"""
        if Path(self.config_path).exists():
            with open(self.config_path, 'r', encoding='utf-8') as f:
                config = yaml.safe_load(f)
                
                objectives_config = config.get("objectives", {})
                for name, obj_config in objectives_config.items():
                    self.objectives[name] = OptimizationObjective(
                        name=name,
                        description=obj_config.get("description", ""),
                        dimension_weights=obj_config.get("dimension_weights", {}),
                        focus_areas=obj_config.get("focus_areas", [])
                    )
                
                # Load default
                default_config = config.get("default", {})
                self.default_objective = OptimizationObjective(
                    name="default",
                    description=default_config.get("description", "Balanced optimization"),
                    dimension_weights=default_config.get("dimension_weights", {})
                )
        else:
            # Fallback defaults
            self.default_objective = OptimizationObjective(
                name="default",
                description="Balanced optimization",
                dimension_weights={
                    "walkability": 0.20,
                    "light_access": 0.15,
                    "space_efficiency": 0.15,
                    "relationship_quality": 0.20,
                    "aesthetic_balance": 0.15,
                    "traffic_flow": 0.10,
                    "feature_access": 0.05
                }
            )
    
    def get_objective(self, name: str) -> Optional[OptimizationObjective]:
        """Get optimization objective by name"""
        return self.objectives.get(name, self.default_objective)
    
    def list_objectives(self) -> List[OptimizationObjective]:
        """List all available optimization objectives"""
        return list(self.objectives.values())
    
    def get_objective_names(self) -> List[str]:
        """Get list of objective names"""
        return list(self.objectives.keys())
    
    def apply_objective_weights(
        self,
        objective_name: str,
        base_weights: Dict[str, float]
    ) -> Dict[str, float]:
        """
        Apply objective weights to base weights.
        
        Args:
            objective_name: Name of optimization objective
            base_weights: Base dimension weights
            
        Returns:
            Modified weights dictionary
        """
        objective = self.get_objective(objective_name)
        
        if objective.name == "default":
            return base_weights
        
        # Use objective weights, fallback to base for missing dimensions
        result = {}
        for dim in base_weights.keys():
            result[dim] = objective.dimension_weights.get(dim, base_weights[dim])
        
        # Normalize weights to sum to 1.0
        total = sum(result.values())
        if total > 0:
            result = {k: v / total for k, v in result.items()}
        
        return result
    
    def evaluate_with_objective(
        self,
        layout_report,
        objective_name: str
    ) -> Dict[str, Any]:
        """
        Re-score a layout report using an optimization objective.
        
        Args:
            layout_report: LayoutReport from LayoutEvaluator
            objective_name: Name of optimization objective
            
        Returns:
            Dictionary with objective-specific score and analysis
        """
        objective = self.get_objective(objective_name)
        
        # Calculate weighted score using objective weights
        objective_score = sum(
            layout_report.dimension_scores[dim].score * weight
            for dim, weight in objective.dimension_weights.items()
            if dim in layout_report.dimension_scores
        ) * 100.0
        
        # Get dimension scores for this objective
        objective_dimension_scores = {
            dim: layout_report.dimension_scores[dim].score
            for dim in objective.dimension_weights.keys()
            if dim in layout_report.dimension_scores
        }
        
        return {
            "objective_name": objective_name,
            "objective_description": objective.description,
            "objective_score": objective_score,
            "original_score": layout_report.overall_score,
            "dimension_scores": objective_dimension_scores,
            "focus_areas": objective.focus_areas,
            "improvement_potential": self._calculate_improvement_potential(
                layout_report, objective
            )
        }
    
    def _calculate_improvement_potential(
        self,
        layout_report,
        objective: OptimizationObjective
    ) -> Dict[str, float]:
        """Calculate improvement potential for each dimension"""
        potential = {}
        
        for dim, weight in objective.dimension_weights.items():
            if dim in layout_report.dimension_scores:
                dim_score = layout_report.dimension_scores[dim].score
                # Potential = how much room for improvement (1.0 - current_score)
                potential[dim] = (1.0 - dim_score) * weight
        
        return potential
    
    def compare_objectives(
        self,
        layout_report,
        objective_names: List[str]
    ) -> Dict[str, Any]:
        """
        Compare how a layout scores under different objectives.
        
        Args:
            layout_report: LayoutReport from LayoutEvaluator
            objective_names: List of objective names to compare
            
        Returns:
            Comparison dictionary with scores for each objective
        """
        comparisons = {}
        
        for obj_name in objective_names:
            eval_result = self.evaluate_with_objective(layout_report, obj_name)
            comparisons[obj_name] = {
                "score": eval_result["objective_score"],
                "description": eval_result["objective_description"]
            }
        
        # Find best objective
        best_objective = max(comparisons.items(), key=lambda x: x[1]["score"])
        
        return {
            "comparisons": comparisons,
            "best_objective": best_objective[0],
            "best_score": best_objective[1]["score"]
        }


def example_usage():
    """Example of using optimization objectives"""
    from evaluation.layout_evaluator import LayoutEvaluator
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],
        "doors": [[0, 0, 1, 2]]
    }
    
    # Create evaluator
    evaluator = LayoutEvaluator(room_config)
    
    # Sample layout
    furniture_list = [
        Furniture(id="bed_1", type="bed", x=3, y=2, width=2, height=1.5, rotation=0),
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0)
    ]
    
    # Evaluate layout
    report = evaluator.evaluate(furniture_list)
    
    # Create objectives manager
    objectives_manager = OptimizationObjectivesManager()
    
    # Evaluate with different objectives
    spacious_result = objectives_manager.evaluate_with_objective(report, "spacious")
    light_result = objectives_manager.evaluate_with_objective(report, "natural_light")
    
    print(f"Original score: {report.overall_score:.1f}")
    print(f"Spacious score: {spacious_result['objective_score']:.1f}")
    print(f"Natural light score: {light_result['objective_score']:.1f}")
    
    # Compare objectives
    comparison = objectives_manager.compare_objectives(
        report,
        ["spacious", "natural_light", "cozy"]
    )
    print(f"\nBest objective: {comparison['best_objective']} ({comparison['best_score']:.1f})")


if __name__ == "__main__":
    example_usage()



