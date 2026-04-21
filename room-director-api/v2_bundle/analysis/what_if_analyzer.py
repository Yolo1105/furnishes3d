"""
What-If Analyzer - Analyzes consequences of hypothetical changes.

Phase 6: Enables users to explore scenarios before committing.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
from core.furniture import Furniture, FurnitureStatus
from evaluation.layout_evaluator import LayoutEvaluator
from generation.single_item_placer import SingleItemPlacer
from generation.change_calculator import ChangeCalculator
import copy


@dataclass
class AdditionAnalysis:
    """Analysis of adding an item"""
    feasible: bool
    placement_options: List[Dict[str, Any]]
    cascading_changes_required: List[Dict[str, Any]]
    impact_on_scores: Dict[str, float]  # Dimension -> score change
    recommendation: str
    estimated_score_change: float


@dataclass
class RemovalAnalysis:
    """Analysis of removing an item"""
    freed_space: Dict[str, float]  # area, dimensions
    rebalancing_suggestions: List[Dict[str, Any]]
    opportunities: List[str]  # What becomes possible
    impact_on_scores: Dict[str, float]
    recommendation: str


@dataclass
class ReplacementAnalysis:
    """Analysis of replacing an item"""
    fits_in_place: bool
    minimum_changes_required: List[Dict[str, Any]]
    alternative_suggestions: List[Dict[str, Any]]  # If replacement doesn't work
    impact_on_scores: Dict[str, float]
    before_after_comparison: Dict[str, Any]
    recommendation: str


class WhatIfAnalyzer:
    """Analyzes consequences of hypothetical changes"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize what-if analyzer"""
        self.room_config = room_config
        self.evaluator = LayoutEvaluator(room_config)
        self.change_calculator = ChangeCalculator()
    
    def analyze_addition(
        self,
        current_layout: List[Furniture],
        new_item_spec: Dict[str, Any]
    ) -> AdditionAnalysis:
        """
        Analyze adding a new item to the layout.
        
        Args:
            current_layout: Current furniture layout
            new_item_spec: Specification of new item (type, width, height, etc.)
            
        Returns:
            AdditionAnalysis with feasibility, options, and impacts
        """
        # Evaluate current layout
        current_report = self.evaluator.evaluate(current_layout)
        current_scores = {dim: dim_score.score for dim, dim_score in current_report.dimension_scores.items()}
        
        # Try to place new item
        placer = SingleItemPlacer(self.room_config, current_layout)
        new_item, placement_metadata = placer.place_item(
            new_item_spec["type"],
            furniture_spec=new_item_spec
        )
        
        if not new_item:
            return AdditionAnalysis(
                feasible=False,
                placement_options=[],
                cascading_changes_required=[],
                impact_on_scores={},
                recommendation=placement_metadata.get("error", "Cannot place item"),
                estimated_score_change=0.0
            )
        
        # Evaluate new layout
        new_layout = current_layout + [new_item]
        new_report = self.evaluator.evaluate(new_layout)
        new_scores = {dim: dim_score.score for dim, dim_score in new_report.dimension_scores.items()}
        
        # Calculate impact
        impact_on_scores = {
            dim: new_scores[dim] - current_scores[dim]
            for dim in current_scores.keys()
        }
        
        # Check for cascading changes
        cascading_changes = []
        if placement_metadata.get("suggested_shifts"):
            cascading_changes = placement_metadata["suggested_shifts"]
        
        # Generate recommendation
        overall_change = new_report.overall_score - current_report.overall_score
        if overall_change > 5:
            recommendation = f"Adding {new_item_spec['type']} improves layout by {overall_change:.1f} points. Recommended."
        elif overall_change > 0:
            recommendation = f"Adding {new_item_spec['type']} slightly improves layout (+{overall_change:.1f} points)."
        elif overall_change > -5:
            recommendation = f"Adding {new_item_spec['type']} slightly degrades layout ({overall_change:.1f} points). Consider alternatives."
        else:
            recommendation = f"Adding {new_item_spec['type']} significantly degrades layout ({overall_change:.1f} points). Not recommended."
        
        return AdditionAnalysis(
            feasible=True,
            placement_options=[{
                "position": placement_metadata["position"],
                "rotation": placement_metadata["rotation"],
                "score": placement_metadata["placement_score"]
            }],
            cascading_changes_required=cascading_changes,
            impact_on_scores=impact_on_scores,
            recommendation=recommendation,
            estimated_score_change=overall_change
        )
    
    def analyze_removal(
        self,
        current_layout: List[Furniture],
        item_to_remove_id: str
    ) -> RemovalAnalysis:
        """
        Analyze removing an item from the layout.
        
        Args:
            current_layout: Current furniture layout
            item_to_remove_id: ID of item to remove
            
        Returns:
            RemovalAnalysis with freed space and opportunities
        """
        # Find item to remove
        item_to_remove = next((f for f in current_layout if f.id == item_to_remove_id), None)
        if not item_to_remove:
            return RemovalAnalysis(
                freed_space={},
                rebalancing_suggestions=[],
                opportunities=[],
                impact_on_scores={},
                recommendation=f"Item {item_to_remove_id} not found in layout"
            )
        
        # Evaluate current layout
        current_report = self.evaluator.evaluate(current_layout)
        current_scores = {dim: dim_score.score for dim, dim_score in current_report.dimension_scores.items()}
        
        # Create layout without item
        new_layout = [f for f in current_layout if f.id != item_to_remove_id]
        
        # Evaluate new layout
        new_report = self.evaluator.evaluate(new_layout)
        new_scores = {dim: dim_score.score for dim, dim_score in new_report.dimension_scores.items()}
        
        # Calculate impact
        impact_on_scores = {
            dim: new_scores[dim] - current_scores[dim]
            for dim in current_scores.keys()
        }
        
        # Calculate freed space
        freed_area = item_to_remove.width * item_to_remove.height
        freed_space = {
            "area": freed_area,
            "width": item_to_remove.width,
            "height": item_to_remove.height,
            "position": (item_to_remove.x, item_to_remove.y)
        }
        
        # Generate opportunities
        opportunities = []
        if freed_area > 2.0:  # More than 2 sqm
            opportunities.append(f"Could fit a small armchair or side table")
        if freed_area > 3.0:
            opportunities.append(f"Could fit a desk or small sofa")
        if freed_area > 4.0:
            opportunities.append(f"Could create a reading corner or workspace")
        
        # Generate rebalancing suggestions
        rebalancing_suggestions = []
        # Check if other items could move into freed space
        for furn in new_layout:
            if furn.width <= item_to_remove.width and furn.height <= item_to_remove.height:
                rebalancing_suggestions.append({
                    "item_id": furn.id,
                    "item_type": furn.type,
                    "suggested_position": (item_to_remove.x, item_to_remove.y),
                    "reason": f"Could move {furn.type} to freed space"
                })
        
        # Generate recommendation
        overall_change = new_report.overall_score - current_report.overall_score
        if overall_change > 5:
            recommendation = f"Removing {item_to_remove.type} improves layout by {overall_change:.1f} points. Recommended."
        elif overall_change > 0:
            recommendation = f"Removing {item_to_remove.type} slightly improves layout (+{overall_change:.1f} points)."
        else:
            recommendation = f"Removing {item_to_remove.type} degrades layout ({overall_change:.1f} points). Consider keeping it."
        
        return RemovalAnalysis(
            freed_space=freed_space,
            rebalancing_suggestions=rebalancing_suggestions,
            opportunities=opportunities,
            impact_on_scores=impact_on_scores,
            recommendation=recommendation
        )
    
    def analyze_replacement(
        self,
        current_layout: List[Furniture],
        old_item_id: str,
        new_item_spec: Dict[str, Any]
    ) -> ReplacementAnalysis:
        """
        Analyze replacing an item with a different size/type.
        
        Enhanced with better cascading change detection and impossible scenario analysis.
        
        Args:
            current_layout: Current furniture layout
            old_item_id: ID of item to replace
            new_item_spec: Specification of replacement item
            
        Returns:
            ReplacementAnalysis with feasibility and impacts
        """
        # Find old item
        old_item = next((f for f in current_layout if f.id == old_item_id), None)
        if not old_item:
            return ReplacementAnalysis(
                fits_in_place=False,
                minimum_changes_required=[],
                alternative_suggestions=[],
                impact_on_scores={},
                before_after_comparison={},
                recommendation=f"Item {old_item_id} not found in layout"
            )
        
        # Evaluate current layout
        current_report = self.evaluator.evaluate(current_layout)
        current_scores = {dim: dim_score.score for dim, dim_score in current_report.dimension_scores.items()}
        
        # Check if replacement fits in current position
        new_width = new_item_spec.get("width", old_item.width)
        new_height = new_item_spec.get("height", old_item.height)
        
        size_increase_x = new_width - old_item.width
        size_increase_y = new_height - old_item.height
        
        fits_in_place = (
            new_width <= old_item.width + 0.5 and  # Allow small expansion
            new_height <= old_item.height + 0.5
        )
        
        # Create replacement item
        replacement_item = Furniture(
            id=old_item_id,
            x=old_item.x,
            y=old_item.y,
            width=new_width,
            height=new_height,
            type=new_item_spec.get("type", old_item.type),
            rotation=old_item.rotation,
            status=FurnitureStatus.REPLACING
        )
        
        # Enhanced: Check cascading conflicts (items that must move)
        new_layout = [f if f.id != old_item_id else replacement_item for f in current_layout]
        
        # Check overlaps and find cascading changes
        minimum_changes = []
        conflicts = self._check_conflicts(replacement_item, new_layout)
        impossible_items = []  # Items that cannot be moved to make room
        
        if conflicts:
            fits_in_place = False
            # Enhanced: Analyze each conflict for cascading impact
            for conflict in conflicts:
                conflicting_item = next(
                    (f for f in current_layout if f.id == conflict["item_id"]),
                    None
                )
                
                if conflicting_item:
                    # Check if conflicting item can be moved
                    can_move = self._can_item_be_moved(conflicting_item, current_layout, replacement_item)
                    
                    if can_move:
                        # Find best position for conflicting item
                        suggested_pos = self._find_best_relocation(
                            conflicting_item, current_layout, replacement_item
                        )
                        minimum_changes.append({
                            "action": "move",
                            "item_id": conflict["item_id"],
                            "item_type": conflicting_item.type,
                            "reason": conflict["reason"],
                            "suggested_position": suggested_pos,
                            "cascading_impact": self._assess_cascading_impact(
                                conflicting_item, suggested_pos, current_layout
                            )
                        })
                    else:
                        # Item cannot be moved - this makes replacement impossible
                        impossible_items.append({
                            "item_id": conflict["item_id"],
                            "item_type": conflicting_item.type,
                            "reason": f"Cannot move {conflicting_item.type} to make room for replacement"
                        })
        
        # Enhanced: Check if replacement makes layout impossible
        if impossible_items:
            # Try to find alternative positions for replacement
            alternative_positions = self._find_alternative_positions(
                replacement_item, current_layout, old_item
            )
            
            if alternative_positions:
                # Replacement can work if moved to alternative position
                best_alt_pos = alternative_positions[0]
                minimum_changes.append({
                    "action": "move_replacement",
                    "item_id": old_item_id,
                    "reason": "Original position blocked, must relocate replacement",
                    "suggested_position": best_alt_pos
                })
            else:
                # Replacement truly impossible
                return ReplacementAnalysis(
                    fits_in_place=False,
                    minimum_changes_required=[],
                    alternative_suggestions=self._generate_alternative_suggestions(
                        old_item, new_item_spec, current_layout
                    ),
                    impact_on_scores={},
                    before_after_comparison={},
                    recommendation=f"Replacement impossible: {len(impossible_items)} item(s) cannot be moved to make room. Consider smaller size or removing blocking items."
                )
        
        # Evaluate new layout (with minimum changes applied if any)
        if minimum_changes:
            # Apply minimum changes to create test layout
            test_layout = self._apply_minimum_changes(new_layout, minimum_changes)
        else:
            test_layout = new_layout
        
        new_report = self.evaluator.evaluate(test_layout)
        new_scores = {dim: dim_score.score for dim, dim_score in new_report.dimension_scores.items()}
        
        # Calculate impact
        impact_on_scores = {
            dim: new_scores[dim] - current_scores[dim]
            for dim in current_scores.keys()
        }
        
        # Enhanced: Generate better alternative suggestions
        alternative_suggestions = []
        if not fits_in_place or impossible_items:
            alternative_suggestions = self._generate_alternative_suggestions(
                old_item, new_item_spec, current_layout
            )
        
        # Before/after comparison
        before_after = {
            "before": {
                "item": old_item.type,
                "size": (old_item.width, old_item.height),
                "position": (old_item.x, old_item.y),
                "score": current_report.overall_score
            },
            "after": {
                "item": new_item_spec.get("type", old_item.type),
                "size": (new_width, new_height),
                "position": (replacement_item.x, replacement_item.y),
                "score": new_report.overall_score
            },
            "score_change": new_report.overall_score - current_report.overall_score,
            "size_change": (size_increase_x, size_increase_y),
            "cascading_changes_count": len(minimum_changes)
        }
        
        # Enhanced recommendation with cascading impact info
        overall_change = new_report.overall_score - current_report.overall_score
        if fits_in_place:
            if overall_change > 0:
                recommendation = f"Replacement fits in place and improves layout (+{overall_change:.1f} points). Recommended."
            else:
                recommendation = f"Replacement fits in place but degrades layout ({overall_change:.1f} points). Consider keeping current item."
        else:
            if minimum_changes:
                cascading_summary = self._summarize_cascading_changes(minimum_changes)
                recommendation = f"Replacement requires {len(minimum_changes)} change(s): {cascading_summary}. Overall impact: {overall_change:+.1f} points."
            else:
                recommendation = f"Replacement does not fit. Consider alternatives or major rearrangement."
        
        return ReplacementAnalysis(
            fits_in_place=fits_in_place,
            minimum_changes_required=minimum_changes,
            alternative_suggestions=alternative_suggestions,
            impact_on_scores=impact_on_scores,
            before_after_comparison=before_after,
            recommendation=recommendation
        )
    
    def _check_conflicts(
        self,
        new_item: Furniture,
        layout: List[Furniture]
    ) -> List[Dict[str, Any]]:
        """Check for conflicts with new item"""
        conflicts = []
        
        for furn in layout:
            if furn.id == new_item.id:
                continue
            
            # Check overlap
            if not (
                new_item.x + new_item.width <= furn.x or
                new_item.x >= furn.x + furn.width or
                new_item.y + new_item.height <= furn.y or
                new_item.y >= furn.y + furn.height
            ):
                conflicts.append({
                    "item_id": furn.id,
                    "item_type": furn.type,
                    "reason": f"Overlaps with {furn.type}",
                    "suggested_position": self._find_nearby_position(furn, layout)
                })
        
        return conflicts
    
    def _find_nearby_position(
        self,
        furniture: Furniture,
        layout: List[Furniture]
    ) -> Optional[Tuple[float, float]]:
        """Find a nearby position for furniture"""
        # Simple: move 1m to the right
        new_x = furniture.x + 1.0
        new_y = furniture.y
        
        if new_x + furniture.width <= self.room_config["room_width"]:
            return (new_x, new_y)
        
        return None


def example_usage():
    """Example of what-if analysis"""
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]]
    }
    
    current_layout = [
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0,
                 status=FurnitureStatus.EXISTING),
        Furniture(id="bed_1", type="bed", x=3, y=2, width=2, height=1.5, rotation=0,
                 status=FurnitureStatus.EXISTING)
    ]
    
    analyzer = WhatIfAnalyzer(room_config)
    
    # Analyze adding a chair
    addition_analysis = analyzer.analyze_addition(
        current_layout,
        {"type": "chair", "width": 0.5, "height": 0.5}
    )
    
    print("Addition Analysis:")
    print(f"  Feasible: {addition_analysis.feasible}")
    print(f"  Recommendation: {addition_analysis.recommendation}")
    print(f"  Score change: {addition_analysis.estimated_score_change:+.1f}")
    
    # Analyze removing desk
    removal_analysis = analyzer.analyze_removal(current_layout, "desk_1")
    print("\nRemoval Analysis:")
    print(f"  Freed space: {removal_analysis.freed_space.get('area', 0):.2f} sqm")
    print(f"  Opportunities: {', '.join(removal_analysis.opportunities)}")
    print(f"  Recommendation: {removal_analysis.recommendation}")


if __name__ == "__main__":
    example_usage()



