"""
Improvement Ladder - Generates progressive improvement steps.

Phase 5: Provides graduated improvement suggestions from easy to hard.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
from core.furniture import Furniture, MoveDifficulty
from evaluation.layout_evaluator import LayoutEvaluator
from evaluation.improvement_suggester import ImprovementSuggester
from generation.change_calculator import ChangeCalculator
from enum import Enum
import copy


class StepEffort(Enum):
    """Effort level for improvement steps"""
    TRIVIAL = "trivial"
    EASY = "easy"
    MODERATE = "moderate"
    HARD = "hard"


@dataclass
class ImprovementStep:
    """A single improvement step"""
    step_number: int
    changes: List[Dict[str, Any]]  # List of changes to make
    cumulative_effort: StepEffort
    score_after: float  # Layout score after this step
    improvement_from_baseline: float  # Improvement from original
    description: str
    estimated_time: Optional[str] = None  # e.g., "5 minutes"


class ImprovementLadder:
    """Generates progressive improvement ladder"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize improvement ladder"""
        self.room_config = room_config
        self.evaluator = LayoutEvaluator(room_config)
        self.suggester = ImprovementSuggester(room_config, self.evaluator)
        self.change_calculator = ChangeCalculator()
    
    def generate_ladder(
        self,
        current_layout: List[Furniture],
        max_steps: int = 5
    ) -> List[ImprovementStep]:
        """
        Generate improvement ladder from current layout.
        
        Args:
            current_layout: Current furniture layout
            max_steps: Maximum number of steps to generate
            
        Returns:
            List of improvement steps, ordered by effort (easy to hard)
        """
        # Evaluate current layout
        baseline_report = self.evaluator.evaluate(current_layout)
        baseline_score = baseline_report.overall_score
        
        # Get improvement suggestions
        suggestions = self.suggester.generate_suggestions(
            current_layout,
            max_suggestions=max_steps * 2
        )
        
        # Group suggestions by effort
        trivial_suggestions = [s for s in suggestions if s.effort.value == "trivial"]
        easy_suggestions = [s for s in suggestions if s.effort.value == "easy"]
        moderate_suggestions = [s for s in suggestions if s.effort.value == "moderate"]
        hard_suggestions = [s for s in suggestions if s.effort.value == "hard"]
        
        # Build ladder
        steps = []
        step_num = 1
        cumulative_layout = current_layout.copy()
        cumulative_score = baseline_score
        
        # Step 1: TRIVIAL changes
        if trivial_suggestions:
            suggestion = trivial_suggestions[0]
            step = self._create_step(
                step_num, suggestion, cumulative_layout, cumulative_score, baseline_score
            )
            steps.append(step)
            cumulative_layout = self._apply_changes(cumulative_layout, suggestion.steps)
            cumulative_score = step.score_after
            step_num += 1
        
        # Step 2: EASY changes
        if easy_suggestions and step_num <= max_steps:
            suggestion = easy_suggestions[0]
            step = self._create_step(
                step_num, suggestion, cumulative_layout, cumulative_score, baseline_score
            )
            steps.append(step)
            cumulative_layout = self._apply_changes(cumulative_layout, suggestion.steps)
            cumulative_score = step.score_after
            step_num += 1
        
        # Step 3: MODERATE changes
        if moderate_suggestions and step_num <= max_steps:
            suggestion = moderate_suggestions[0]
            step = self._create_step(
                step_num, suggestion, cumulative_layout, cumulative_score, baseline_score
            )
            steps.append(step)
            cumulative_layout = self._apply_changes(cumulative_layout, suggestion.steps)
            cumulative_score = step.score_after
            step_num += 1
        
        # Step 4+: Additional improvements
        remaining_suggestions = (
            trivial_suggestions[1:] +
            easy_suggestions[1:] +
            moderate_suggestions[1:] +
            hard_suggestions
        )
        
        for suggestion in remaining_suggestions[:max_steps - step_num + 1]:
            step = self._create_step(
                step_num, suggestion, cumulative_layout, cumulative_score, baseline_score
            )
            steps.append(step)
            cumulative_layout = self._apply_changes(cumulative_layout, suggestion.steps)
            cumulative_score = step.score_after
            step_num += 1
            
            if step_num > max_steps:
                break
        
        return steps
    
    def _create_step(
        self,
        step_num: int,
        suggestion,
        current_layout: List[Furniture],
        current_score: float,
        baseline_score: float
    ) -> ImprovementStep:
        """Create an improvement step from a suggestion"""
        # Determine cumulative effort
        effort_map = {
            "trivial": StepEffort.TRIVIAL,
            "easy": StepEffort.EASY,
            "moderate": StepEffort.MODERATE,
            "hard": StepEffort.HARD
        }
        cumulative_effort = effort_map.get(suggestion.effort.value, StepEffort.MODERATE)
        
        # Estimate time
        time_map = {
            StepEffort.TRIVIAL: "2-5 minutes",
            StepEffort.EASY: "5-10 minutes",
            StepEffort.MODERATE: "15-30 minutes",
            StepEffort.HARD: "30-60 minutes"
        }
        estimated_time = time_map.get(cumulative_effort, "15-30 minutes")
        
        return ImprovementStep(
            step_number=step_num,
            changes=suggestion.steps,
            cumulative_effort=cumulative_effort,
            score_after=suggestion.estimated_after_score,
            improvement_from_baseline=suggestion.estimated_after_score - baseline_score,
            description=suggestion.description,
            estimated_time=estimated_time
        )
    
    def _apply_changes(
        self,
        layout: List[Furniture],
        changes: List[Dict[str, Any]]
    ) -> List[Furniture]:
        """Apply changes to layout (creates new layout)"""
        new_layout = [copy.deepcopy(f) for f in layout]
        
        for change in changes:
            if change["action"] == "move":
                item_id = change["item_id"]
                new_pos = change["to"]
                
                for furn in new_layout:
                    if furn.id == item_id:
                        furn.x, furn.y = new_pos
                        break
        
        return new_layout


def example_usage():
    """Example of improvement ladder"""
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],
        "doors": [[0, 0, 1, 2]]
    }
    
    current_layout = [
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0,
                 status=FurnitureStatus.EXISTING),
        Furniture(id="bed_1", type="bed", x=0.5, y=0, width=2, height=1.5, rotation=0,
                 status=FurnitureStatus.EXISTING)
    ]
    
    ladder = ImprovementLadder(room_config)
    steps = ladder.generate_ladder(current_layout, max_steps=4)
    
    print("Improvement Ladder:")
    for step in steps:
        print(f"\nStep {step.step_number} ({step.cumulative_effort.value}):")
        print(f"  {step.description}")
        print(f"  Score: {step.score_after:.1f} (+{step.improvement_from_baseline:.1f} from baseline)")
        print(f"  Estimated time: {step.estimated_time}")


if __name__ == "__main__":
    example_usage()



