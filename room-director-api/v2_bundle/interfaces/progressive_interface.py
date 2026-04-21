"""
Progressive Interface - Presents improvement ladder to user.

Phase 5: Allows users to stop at any step and apply changes incrementally.
"""

from typing import Dict, List, Optional, Tuple, Any
from suggestions.improvement_ladder import ImprovementLadder, ImprovementStep
from core.furniture import Furniture
from interfaces.layout_exporter import LayoutExporter
import copy


class ProgressiveInterface:
    """Presents progressive improvement ladder to users"""
    
    def __init__(self, room_config: Dict[str, Any], current_layout: List[Furniture]):
        """Initialize with room config and current layout"""
        self.room_config = room_config
        self.current_layout = current_layout
        self.ladder_generator = ImprovementLadder(room_config)
        self.steps: List[ImprovementStep] = []
        self.applied_steps: List[int] = []  # Step numbers that have been applied
    
    def generate_ladder(self, max_steps: int = 5) -> List[ImprovementStep]:
        """Generate improvement ladder"""
        self.steps = self.ladder_generator.generate_ladder(
            self.current_layout,
            max_steps=max_steps
        )
        return self.steps
    
    def display_ladder(self) -> str:
        """Display improvement ladder as formatted text"""
        if not self.steps:
            return "No improvement steps available. Generate ladder first."
        
        lines = ["Improvement Ladder:", "=" * 50]
        
        for step in self.steps:
            status = "✓ Applied" if step.step_number in self.applied_steps else "○ Pending"
            lines.append(f"\nStep {step.step_number} ({step.cumulative_effort.value.upper()}) - {status}")
            lines.append(f"  {step.description}")
            lines.append(f"  Score: {step.score_after:.1f}/100 (+{step.improvement_from_baseline:.1f} from baseline)")
            lines.append(f"  Estimated time: {step.estimated_time}")
            
            if step.changes:
                lines.append(f"  Changes:")
                for change in step.changes:
                    if change.get("action") == "move":
                        lines.append(f"    - Move {change.get('item_id', 'item')} to {change.get('to', 'new position')}")
        
        return "\n".join(lines)
    
    def apply_step(self, step_number: int) -> Tuple[bool, Optional[List[Furniture]], Dict[str, Any]]:
        """
        Apply a specific step.
        
        Args:
            step_number: Step number to apply (1-indexed)
            
        Returns:
            (success, new_layout, metadata)
        """
        if not self.steps:
            return False, None, {"error": "No steps available. Generate ladder first."}
        
        step = next((s for s in self.steps if s.step_number == step_number), None)
        if not step:
            return False, None, {"error": f"Step {step_number} not found"}
        
        if step_number in self.applied_steps:
            return False, None, {"error": f"Step {step_number} already applied"}
        
        # Apply changes
        new_layout = self.current_layout.copy()
        for change in step.changes:
            new_layout = self._apply_change(new_layout, change)
        
        # Mark step as applied
        self.applied_steps.append(step_number)
        
        # Update current layout
        self.current_layout = new_layout
        
        metadata = {
            "step_number": step_number,
            "description": step.description,
            "score_after": step.score_after,
            "improvement": step.improvement_from_baseline
        }
        
        return True, new_layout, metadata
    
    def apply_up_to_step(self, step_number: int) -> Tuple[bool, Optional[List[Furniture]], Dict[str, Any]]:
        """
        Apply all steps up to and including specified step.
        
        Args:
            step_number: Last step to apply
            
        Returns:
            (success, new_layout, metadata)
        """
        if not self.steps:
            return False, None, {"error": "No steps available. Generate ladder first."}
        
        new_layout = self.current_layout.copy()
        applied = []
        
        for step in self.steps:
            if step.step_number <= step_number and step.step_number not in self.applied_steps:
                for change in step.changes:
                    new_layout = self._apply_change(new_layout, change)
                applied.append(step.step_number)
                self.applied_steps.append(step.step_number)
        
        if not applied:
            return False, None, {"error": "No new steps to apply"}
        
        # Update current layout
        self.current_layout = new_layout
        
        # Get final score
        from evaluation.layout_evaluator import LayoutEvaluator
        evaluator = LayoutEvaluator(self.room_config)
        final_report = evaluator.evaluate(new_layout)
        
        metadata = {
            "steps_applied": applied,
            "final_score": final_report.overall_score,
            "total_improvement": final_report.overall_score - self._get_baseline_score()
        }
        
        return True, new_layout, metadata
    
    def _apply_change(
        self,
        layout: List[Furniture],
        change: Dict[str, Any]
    ) -> List[Furniture]:
        """Apply a single change to layout"""
        new_layout = [copy.deepcopy(f) for f in layout]
        
        if change.get("action") == "move":
            item_id = change.get("item_id")
            new_pos = change.get("to")
            
            if item_id and new_pos:
                for furn in new_layout:
                    if furn.id == item_id:
                        furn.x, furn.y = new_pos
                        break
        
        return new_layout
    
    def _get_baseline_score(self) -> float:
        """Get baseline score (score before any steps)"""
        from evaluation.layout_evaluator import LayoutEvaluator
        evaluator = LayoutEvaluator(self.room_config)
        
        # Reconstruct original layout (before any steps)
        # This is simplified - in practice, would store baseline
        if self.steps:
            # Calculate baseline from first step's before_score
            return self.steps[0].score_after - self.steps[0].improvement_from_baseline
        else:
            report = evaluator.evaluate(self.current_layout)
            return report.overall_score
    
    def show_before_after(self, step_number: int) -> Dict[str, Any]:
        """Show before/after comparison for a step"""
        step = next((s for s in self.steps if s.step_number == step_number), None)
        if not step:
            return {"error": f"Step {step_number} not found"}
        
        # Before layout
        before_layout = self.current_layout.copy()
        
        # After layout (apply step)
        after_layout = before_layout.copy()
        for change in step.changes:
            after_layout = self._apply_change(after_layout, change)
        
        # Generate diff
        diff = LayoutExporter.generate_diff(before_layout, after_layout)
        
        return {
            "step_number": step_number,
            "description": step.description,
            "before_score": step.score_after - step.improvement_from_baseline,
            "after_score": step.score_after,
            "improvement": step.improvement_from_baseline,
            "diff": diff
        }
    
    def export_ladder_report(self, file_path: str):
        """Export ladder report to file"""
        report = {
            "current_layout_score": self._get_baseline_score(),
            "steps": [
                {
                    "step_number": step.step_number,
                    "description": step.description,
                    "effort": step.cumulative_effort.value,
                    "score_after": step.score_after,
                    "improvement": step.improvement_from_baseline,
                    "estimated_time": step.estimated_time,
                    "applied": step.step_number in self.applied_steps
                }
                for step in self.steps
            ],
            "applied_steps": self.applied_steps
        }
        
        import json
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2)


def example_usage():
    """Example of progressive interface"""
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8
    }
    
    current_layout = [
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0,
                 status=FurnitureStatus.EXISTING)
    ]
    
    interface = ProgressiveInterface(room_config, current_layout)
    steps = interface.generate_ladder(max_steps=4)
    
    print(interface.display_ladder())
    
    # Apply first step
    success, new_layout, metadata = interface.apply_step(1)
    if success:
        print(f"\nApplied step 1: {metadata['description']}")
        print(f"New score: {metadata['score_after']:.1f}")


if __name__ == "__main__":
    example_usage()





