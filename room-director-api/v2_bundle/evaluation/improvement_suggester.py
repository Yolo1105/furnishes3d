"""
Improvement Suggester - Generates ranked improvement suggestions.

Phase 2: Suggests improvements ranked by impact-to-effort ratio.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass
from core.furniture import Furniture, MoveDifficulty
from evaluation.issue_detector import IssueDetector, DetectedIssue, FixEffort
from evaluation.layout_evaluator import LayoutEvaluator
import math


@dataclass
class ImprovementSuggestion:
    """A single improvement suggestion"""
    suggestion_id: str
    change_type: str  # "move", "rotate", "remove", "add"
    description: str
    affected_items: List[str]
    effort: FixEffort
    estimated_impact: float  # 0.0 to 1.0
    impact_to_effort_ratio: float
    before_score: float
    estimated_after_score: float
    steps: List[Dict[str, Any]]  # Detailed steps to implement


class ImprovementSuggester:
    """Generates improvement suggestions ranked by impact-to-effort ratio"""
    
    def __init__(self, room_config: Dict[str, Any], layout_evaluator: LayoutEvaluator):
        """Initialize with room config and layout evaluator"""
        self.room_config = room_config
        self.evaluator = layout_evaluator
        self.issue_detector = IssueDetector(room_config)
    
    def generate_suggestions(
        self,
        furniture_list: List[Furniture],
        max_suggestions: int = 10
    ) -> List[ImprovementSuggestion]:
        """
        Generate improvement suggestions.
        
        Args:
            furniture_list: Current layout
            max_suggestions: Maximum number of suggestions to return
            
        Returns:
            List of suggestions, sorted by impact-to-effort ratio
        """
        suggestions = []
        
        # Get current evaluation
        current_report = self.evaluator.evaluate(furniture_list)
        current_score = current_report.overall_score
        
        # Generate single-move improvements
        suggestions.extend(self._generate_single_move_improvements(furniture_list, current_score))
        
        # Generate two-move improvements
        suggestions.extend(self._generate_two_move_improvements(furniture_list, current_score))
        
        # Generate multi-move optimizations
        suggestions.extend(self._generate_multi_move_improvements(furniture_list, current_score))
        
        # Sort by impact-to-effort ratio
        suggestions.sort(key=lambda s: s.impact_to_effort_ratio, reverse=True)
        
        return suggestions[:max_suggestions]
    
    def _generate_single_move_improvements(
        self,
        furniture_list: List[Furniture],
        current_score: float
    ) -> List[ImprovementSuggestion]:
        """Generate single-move improvements"""
        suggestions = []
        
        # Get detected issues
        issues = self.issue_detector.detect_all_issues(furniture_list)
        
        for issue in issues:
            if issue.issue_type == "low_light" and len(issue.affected_items) == 1:
                # Move furniture closer to window
                furn_id = issue.affected_items[0]
                furniture = next(f for f in furniture_list if f.id == furn_id)
                
                # Find better position near window
                better_pos = self._find_position_near_window(furniture)
                
                if better_pos:
                    # Estimate impact
                    impact = 0.15  # Moving to light improves light_access dimension
                    
                    suggestion = ImprovementSuggestion(
                        suggestion_id=f"move_{furn_id}_to_light",
                        change_type="move",
                        description=f"Move {furniture.type} closer to window for better natural light",
                        affected_items=[furn_id],
                        effort=issue.fix_effort,
                        estimated_impact=impact,
                        impact_to_effort_ratio=impact / self._effort_to_score(issue.fix_effort),
                        before_score=current_score,
                        estimated_after_score=current_score + impact * 100,
                        steps=[{
                            "action": "move",
                            "item_id": furn_id,
                            "from": (furniture.x, furniture.y),
                            "to": better_pos
                        }]
                    )
                    suggestions.append(suggestion)
            
            elif issue.issue_type == "blocked_door" and len(issue.affected_items) == 1:
                # Move furniture away from door
                furn_id = issue.affected_items[0]
                furniture = next(f for f in furniture_list if f.id == furn_id)
                
                # Find position away from door
                better_pos = self._find_position_away_from_door(furniture)
                
                if better_pos:
                    impact = 0.20  # Fixing blocked door improves walkability
                    
                    suggestion = ImprovementSuggestion(
                        suggestion_id=f"move_{furn_id}_from_door",
                        change_type="move",
                        description=f"Move {furniture.type} away from door",
                        affected_items=[furn_id],
                        effort=issue.fix_effort,
                        estimated_impact=impact,
                        impact_to_effort_ratio=impact / self._effort_to_score(issue.fix_effort),
                        before_score=current_score,
                        estimated_after_score=current_score + impact * 100,
                        steps=[{
                            "action": "move",
                            "item_id": furn_id,
                            "from": (furniture.x, furniture.y),
                            "to": better_pos
                        }]
                    )
                    suggestions.append(suggestion)
            
            elif issue.issue_type == "poor_relationship" and len(issue.affected_items) == 1:
                # Move related furniture closer
                furn_id = issue.affected_items[0]
                furniture = next(f for f in furniture_list if f.id == furn_id)
                
                # Find related furniture
                related_pos = self._find_position_near_related(furniture, furniture_list)
                
                if related_pos:
                    impact = 0.15  # Improving relationship quality
                    
                    suggestion = ImprovementSuggestion(
                        suggestion_id=f"move_{furn_id}_to_related",
                        change_type="move",
                        description=f"Move {furniture.type} closer to related furniture",
                        affected_items=[furn_id],
                        effort=issue.fix_effort,
                        estimated_impact=impact,
                        impact_to_effort_ratio=impact / self._effort_to_score(issue.fix_effort),
                        before_score=current_score,
                        estimated_after_score=current_score + impact * 100,
                        steps=[{
                            "action": "move",
                            "item_id": furn_id,
                            "from": (furniture.x, furniture.y),
                            "to": related_pos
                        }]
                    )
                    suggestions.append(suggestion)
        
        return suggestions
    
    def _generate_two_move_improvements(
        self,
        furniture_list: List[Furniture],
        current_score: float
    ) -> List[ImprovementSuggestion]:
        """Generate two-move improvements"""
        suggestions = []
        
        # Example: Fix asymmetry by moving both nightstands
        nightstands = [f for f in furniture_list if f.type == 'nightstand']
        beds = [f for f in furniture_list if f.type == 'bed']
        
        if len(nightstands) == 2 and beds:
            bed = beds[0]
            ns1, ns2 = nightstands[0], nightstands[1]
            
            # Check if asymmetric
            bed_center_x = bed.x + bed.width / 2
            dist1 = abs((ns1.x + ns1.width/2) - bed_center_x)
            dist2 = abs((ns2.x + ns2.width/2) - bed_center_x)
            
            if abs(dist1 - dist2) > 0.3:
                # Calculate symmetric positions
                symmetric_pos1, symmetric_pos2 = self._calculate_symmetric_positions(bed, ns1, ns2)
                
                if symmetric_pos1 and symmetric_pos2:
                    impact = 0.10  # Improving aesthetic balance
                    
                    suggestion = ImprovementSuggestion(
                        suggestion_id="symmetrize_nightstands",
                        change_type="move",
                        description="Align nightstands symmetrically around bed",
                        affected_items=[ns1.id, ns2.id],
                        effort=FixEffort.EASY,
                        estimated_impact=impact,
                        impact_to_effort_ratio=impact / self._effort_to_score(FixEffort.EASY),
                        before_score=current_score,
                        estimated_after_score=current_score + impact * 100,
                        steps=[
                            {
                                "action": "move",
                                "item_id": ns1.id,
                                "from": (ns1.x, ns1.y),
                                "to": symmetric_pos1
                            },
                            {
                                "action": "move",
                                "item_id": ns2.id,
                                "from": (ns2.x, ns2.y),
                                "to": symmetric_pos2
                            }
                        ]
                    )
                    suggestions.append(suggestion)
        
        return suggestions
    
    def _generate_multi_move_improvements(
        self,
        furniture_list: List[Furniture],
        current_score: float
    ) -> List[ImprovementSuggestion]:
        """Generate multi-move optimizations"""
        suggestions = []
        
        # Example: Major rearrangement for better flow
        # This would involve more complex analysis
        # For now, return empty list - can be enhanced later
        
        return suggestions
    
    def _effort_to_score(self, effort: FixEffort) -> float:
        """Convert effort to numeric score for ratio calculation"""
        effort_scores = {
            FixEffort.TRIVIAL: 1.0,
            FixEffort.EASY: 2.0,
            FixEffort.MODERATE: 3.0,
            FixEffort.HARD: 5.0
        }
        return effort_scores.get(effort, 3.0)
    
    def _find_position_near_window(self, furniture: Furniture) -> Optional[Tuple[float, float]]:
        """Find a position near a window for furniture"""
        if not self.room_config.get("windows"):
            return None
        
        window = self.room_config["windows"][0]
        if isinstance(window, (list, tuple)) and len(window) >= 2:
            wx = window[0]
            wy = window[1]
            
            # Position furniture near window (within 2m)
            new_x = max(0.1, min(wx - furniture.width / 2, self.room_config["room_width"] - furniture.width - 0.1))
            new_y = max(0.1, min(wy - 1.0, self.room_config["room_height"] - furniture.height - 0.1))
            
            return (new_x, new_y)
        
        return None
    
    def _find_position_away_from_door(self, furniture: Furniture) -> Optional[Tuple[float, float]]:
        """Find a position away from door"""
        if not self.room_config.get("doors"):
            return None
        
        door = self.room_config["doors"][0]
        if isinstance(door, (list, tuple)) and len(door) >= 2:
            door_x, door_y = door[0], door[1]
            
            # Move to opposite side of room
            new_x = max(0.1, self.room_config["room_width"] - furniture.width - 2.0)
            new_y = max(0.1, self.room_config["room_height"] - furniture.height - 2.0)
            
            return (new_x, new_y)
        
        return None
    
    def _find_position_near_related(self, furniture: Furniture, furniture_list: List[Furniture]) -> Optional[Tuple[float, float]]:
        """Find position near related furniture"""
        # For desk, find chair
        if furniture.type == 'desk':
            chairs = [f for f in furniture_list if f.type == 'chair']
            if chairs:
                chair = chairs[0]
                # Position desk so chair can be in front
                new_x = max(0.1, chair.x - furniture.width - 0.5)
                new_y = chair.y
                return (new_x, new_y)
        
        return None
    
    def _calculate_symmetric_positions(
        self,
        bed: Furniture,
        ns1: Furniture,
        ns2: Furniture
    ) -> Tuple[Optional[Tuple[float, float]], Optional[Tuple[float, float]]]:
        """Calculate symmetric positions for nightstands around bed"""
        bed_center_x = bed.x + bed.width / 2
        bed_y = bed.y + bed.height / 2 - ns1.height / 2
        
        # Position on left and right sides
        left_x = bed.x - ns1.width - 0.2
        right_x = bed.x + bed.width + 0.2
        
        # Check bounds
        if left_x < 0 or right_x + ns2.width > self.room_config["room_width"]:
            return None, None
        
        return (left_x, bed_y), (right_x, bed_y)


def example_usage():
    """Example of improvement suggestions"""
    from core.furniture import Furniture
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "doors": [[0, 0, 1, 2]],
        "windows": [[2, 7, 2, 1]]
    }
    
    evaluator = LayoutEvaluator(room_config)
    suggester = ImprovementSuggester(room_config, evaluator)
    
    furniture_list = [
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0),  # Far from window
        Furniture(id="bed_1", type="bed", x=0.5, y=0, width=2, height=1.5, rotation=0)  # Blocks door
    ]
    
    suggestions = suggester.generate_suggestions(furniture_list, max_suggestions=5)
    
    print(f"Generated {len(suggestions)} suggestions:")
    for i, suggestion in enumerate(suggestions, 1):
        print(f"\n{i}. {suggestion.description}")
        print(f"   Impact: {suggestion.estimated_impact:.2f}, Effort: {suggestion.effort.value}")
        print(f"   Impact/Effort: {suggestion.impact_to_effort_ratio:.3f}")
        print(f"   Estimated score improvement: {suggestion.estimated_after_score - suggestion.before_score:.1f} points")


if __name__ == "__main__":
    example_usage()





