"""
Step Generator - Generates single-move, two-move, and multi-move improvements.

Phase 5: Generates improvement steps ranked by impact-to-effort ratio.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture, MoveDifficulty
from evaluation.layout_evaluator import LayoutEvaluator
from evaluation.issue_detector import IssueDetector
from generation.change_calculator import ChangeCalculator
import copy
import math


class StepGenerator:
    """Generates improvement steps of various complexities"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize step generator"""
        self.room_config = room_config
        self.evaluator = LayoutEvaluator(room_config)
        self.issue_detector = IssueDetector(room_config)
        self.change_calculator = ChangeCalculator()
    
    def generate_single_move_improvements(
        self,
        furniture_list: List[Furniture]
    ) -> List[Dict[str, Any]]:
        """Generate single-move improvements"""
        improvements = []
        
        # Get issues
        issues = self.issue_detector.detect_all_issues(furniture_list)
        
        # Evaluate current layout
        current_report = self.evaluator.evaluate(furniture_list)
        current_score = current_report.overall_score
        
        for issue in issues:
            if len(issue.affected_items) == 1:
                item_id = issue.affected_items[0]
                furniture = next(f for f in furniture_list if f.id == item_id)
                
                # Generate fix for this issue
                fix = self._generate_fix_for_issue(furniture, issue, furniture_list)
                
                if fix:
                    # Estimate impact
                    impact = self._estimate_impact(fix, furniture_list, current_score)
                    
                    improvements.append({
                        "type": "single_move",
                        "item_id": item_id,
                        "item_type": furniture.type,
                        "change": fix,
                        "effort": issue.fix_effort.value,
                        "impact": impact,
                        "impact_to_effort": impact / self._effort_to_score(issue.fix_effort),
                        "description": issue.suggestion or f"Fix {issue.issue_type} for {furniture.type}"
                    })
        
        # Sort by impact-to-effort ratio
        improvements.sort(key=lambda x: x["impact_to_effort"], reverse=True)
        
        return improvements
    
    def generate_two_move_improvements(
        self,
        furniture_list: List[Furniture]
    ) -> List[Dict[str, Any]]:
        """Generate two-move improvements"""
        improvements = []
        
        current_report = self.evaluator.evaluate(furniture_list)
        current_score = current_report.overall_score
        
        # Example: Fix asymmetry
        nightstands = [f for f in furniture_list if f.type == 'nightstand']
        beds = [f for f in furniture_list if f.type == 'bed']
        
        if len(nightstands) == 2 and beds:
            bed = beds[0]
            ns1, ns2 = nightstands[0], nightstands[1]
            
            # Check asymmetry
            bed_center_x = bed.x + bed.width / 2
            dist1 = abs((ns1.x + ns1.width/2) - bed_center_x)
            dist2 = abs((ns2.x + ns2.width/2) - bed_center_x)
            
            if abs(dist1 - dist2) > 0.3:
                # Calculate symmetric positions
                symmetric_pos1, symmetric_pos2 = self._calculate_symmetric_positions(bed, ns1, ns2)
                
                if symmetric_pos1 and symmetric_pos2:
                    changes = [
                        {"action": "move", "item_id": ns1.id, "to": symmetric_pos1},
                        {"action": "move", "item_id": ns2.id, "to": symmetric_pos2}
                    ]
                    
                    impact = self._estimate_impact_for_changes(changes, furniture_list, current_score)
                    
                    improvements.append({
                        "type": "two_move",
                        "item_ids": [ns1.id, ns2.id],
                        "changes": changes,
                        "effort": "easy",
                        "impact": impact,
                        "impact_to_effort": impact / 2.0,
                        "description": "Align nightstands symmetrically around bed"
                    })
        
        return improvements
    
    def generate_multi_move_optimizations(
        self,
        furniture_list: List[Furniture],
        max_moves: int = 3
    ) -> List[Dict[str, Any]]:
        """Generate multi-move optimizations"""
        improvements = []
        
        # This is a simplified version - full implementation would use
        # more sophisticated optimization algorithms
        
        current_report = self.evaluator.evaluate(furniture_list)
        current_score = current_report.overall_score
        
        # Get top issues
        issues = self.issue_detector.detect_all_issues(furniture_list)
        high_priority_issues = [i for i in issues if i.severity.value == "high"][:max_moves]
        
        if len(high_priority_issues) >= 2:
            changes = []
            for issue in high_priority_issues:
                if len(issue.affected_items) == 1:
                    item_id = issue.affected_items[0]
                    furniture = next(f for f in furniture_list if f.id == item_id)
                    fix = self._generate_fix_for_issue(furniture, issue, furniture_list)
                    if fix:
                        changes.append(fix)
            
            if len(changes) >= 2:
                impact = self._estimate_impact_for_changes(changes, furniture_list, current_score)
                
                improvements.append({
                    "type": "multi_move",
                    "item_ids": [c.get("item_id") for c in changes if "item_id" in c],
                    "changes": changes,
                    "effort": "moderate",
                    "impact": impact,
                    "impact_to_effort": impact / 3.0,
                    "description": f"Fix {len(changes)} high-priority issues"
                })
        
        return improvements
    
    def _generate_fix_for_issue(
        self,
        furniture: Furniture,
        issue,
        furniture_list: List[Furniture]
    ) -> Optional[Dict[str, Any]]:
        """Generate a fix for a specific issue"""
        if issue.issue_type == "low_light":
            # Move closer to window
            better_pos = self._find_position_near_window(furniture)
            if better_pos:
                return {
                    "action": "move",
                    "item_id": furniture.id,
                    "from": (furniture.x, furniture.y),
                    "to": better_pos
                }
        
        elif issue.issue_type == "blocked_door":
            # Move away from door
            better_pos = self._find_position_away_from_door(furniture)
            if better_pos:
                return {
                    "action": "move",
                    "item_id": furniture.id,
                    "from": (furniture.x, furniture.y),
                    "to": better_pos
                }
        
        elif issue.issue_type == "poor_relationship":
            # Move closer to related furniture
            better_pos = self._find_position_near_related(furniture, furniture_list)
            if better_pos:
                return {
                    "action": "move",
                    "item_id": furniture.id,
                    "from": (furniture.x, furniture.y),
                    "to": better_pos
                }
        
        return None
    
    def _estimate_impact(
        self,
        change: Dict[str, Any],
        furniture_list: List[Furniture],
        current_score: float
    ) -> float:
        """Estimate impact of a single change"""
        # Apply change to layout
        new_layout = self._apply_change(furniture_list, change)
        
        # Evaluate new layout
        new_report = self.evaluator.evaluate(new_layout)
        new_score = new_report.overall_score
        
        # Return improvement
        return (new_score - current_score) / 100.0  # Normalize to 0-1
    
    def _estimate_impact_for_changes(
        self,
        changes: List[Dict[str, Any]],
        furniture_list: List[Furniture],
        current_score: float
    ) -> float:
        """Estimate impact of multiple changes"""
        new_layout = furniture_list.copy()
        for change in changes:
            new_layout = self._apply_change(new_layout, change)
        
        new_report = self.evaluator.evaluate(new_layout)
        new_score = new_report.overall_score
        
        return (new_score - current_score) / 100.0
    
    def _apply_change(
        self,
        furniture_list: List[Furniture],
        change: Dict[str, Any]
    ) -> List[Furniture]:
        """Apply a change to layout"""
        new_layout = [copy.deepcopy(f) for f in furniture_list]
        
        if change["action"] == "move":
            item_id = change["item_id"]
            new_pos = change["to"]
            
            for furn in new_layout:
                if furn.id == item_id:
                    furn.x, furn.y = new_pos
                    break
        
        return new_layout
    
    def _effort_to_score(self, effort) -> float:
        """Convert effort to numeric score"""
        effort_scores = {
            "trivial": 1.0,
            "easy": 2.0,
            "moderate": 3.0,
            "hard": 5.0
        }
        return effort_scores.get(effort.value if hasattr(effort, 'value') else effort, 3.0)
    
    def _find_position_near_window(self, furniture: Furniture) -> Optional[Tuple[float, float]]:
        """Find position near window"""
        windows = self.room_config.get("windows", [])
        if not windows:
            return None
        
        window = windows[0]
        if isinstance(window, (list, tuple)) and len(window) >= 2:
            wx = window[0]
            wy = window[1]
            
            new_x = max(0.1, min(wx - furniture.width / 2, self.room_config["room_width"] - furniture.width - 0.1))
            new_y = max(0.1, min(wy - 1.0, self.room_config["room_height"] - furniture.height - 0.1))
            
            return (new_x, new_y)
        
        return None
    
    def _find_position_away_from_door(self, furniture: Furniture) -> Optional[Tuple[float, float]]:
        """Find position away from door"""
        doors = self.room_config.get("doors", [])
        if not doors:
            return None
        
        new_x = max(0.1, self.room_config["room_width"] - furniture.width - 2.0)
        new_y = max(0.1, self.room_config["room_height"] - furniture.height - 2.0)
        
        return (new_x, new_y)
    
    def _find_position_near_related(self, furniture: Furniture, furniture_list: List[Furniture]) -> Optional[Tuple[float, float]]:
        """Find position near related furniture"""
        if furniture.type == 'desk':
            chairs = [f for f in furniture_list if f.type == 'chair']
            if chairs:
                chair = chairs[0]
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
        """Calculate symmetric positions"""
        bed_center_x = bed.x + bed.width / 2
        bed_y = bed.y + bed.height / 2 - ns1.height / 2
        
        left_x = bed.x - ns1.width - 0.2
        right_x = bed.x + bed.width + 0.2
        
        if left_x < 0 or right_x + ns2.width > self.room_config["room_width"]:
            return None, None
        
        return (left_x, bed_y), (right_x, bed_y)


def example_usage():
    """Example of step generation"""
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],
        "doors": [[0, 0, 1, 2]]
    }
    
    furniture_list = [
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0,
                 status=FurnitureStatus.EXISTING),
        Furniture(id="bed_1", type="bed", x=0.5, y=0, width=2, height=1.5, rotation=0,
                 status=FurnitureStatus.EXISTING)
    ]
    
    generator = StepGenerator(room_config)
    
    single_moves = generator.generate_single_move_improvements(furniture_list)
    print(f"Single-move improvements: {len(single_moves)}")
    for imp in single_moves[:3]:
        print(f"  {imp['description']} (impact/effort: {imp['impact_to_effort']:.3f})")


if __name__ == "__main__":
    example_usage()





