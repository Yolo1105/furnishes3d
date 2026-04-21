"""
Reasoning Tracker - Tracks decision rationale during layout generation.

Phase 7: Records why each furniture item was placed where it was, linking
decisions to user constraints, lifestyle hints, and aesthetic preferences.
"""

from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from core.furniture import Furniture
from nlp.intent_parser import ParsedIntent


@dataclass
class PlacementReason:
    """Represents the reasoning behind a furniture placement"""
    furniture_id: str
    furniture_type: str
    position: Tuple[float, float]
    rotation: float
    reasons: List[str] = field(default_factory=list)
    constraints_applied: List[str] = field(default_factory=list)
    lifestyle_influences: List[str] = field(default_factory=list)
    aesthetic_influences: List[str] = field(default_factory=list)
    alternatives_considered: List[str] = field(default_factory=list)
    timestamp: datetime = field(default_factory=datetime.now)


class ReasoningTracker:
    """Tracks reasoning for layout decisions"""
    
    def __init__(self):
        """Initialize empty tracker"""
        self.placement_reasons: List[PlacementReason] = []
        self.decision_history: List[Dict[str, Any]] = []
    
    def record_placement(
        self,
        furniture: Furniture,
        intent: ParsedIntent,
        constraints: Dict[str, Any],
        alternatives: Optional[List[Tuple[float, float]]] = None
    ) -> PlacementReason:
        """
        Record the reasoning for placing a furniture item.
        
        Args:
            furniture: The furniture item that was placed
            intent: User intent that influenced placement
            constraints: Constraints that were applied
            alternatives: Alternative positions that were considered
            
        Returns:
            PlacementReason object
        """
        reason = PlacementReason(
            furniture_id=furniture.id,
            furniture_type=furniture.type,
            position=(furniture.x, furniture.y),
            rotation=furniture.rotation
        )
        
        # Extract reasons from constraints
        if constraints.get('near_window'):
            reason.reasons.append("near window for natural lighting")
            reason.constraints_applied.append("near_window")
        
        if constraints.get('must_touch_wall'):
            reason.reasons.append("against wall to maximize space")
            reason.constraints_applied.append("must_touch_wall")
        
        if constraints.get('require_walkable'):
            reason.reasons.append("ensuring walkable access")
            reason.constraints_applied.append("require_walkable")
        
        if constraints.get('preferred_position') == 'corner':
            reason.reasons.append("in corner as preferred")
            reason.constraints_applied.append("corner_position")
        
        # Lifestyle influences
        for lifestyle in intent.lifestyle_hints:
            if lifestyle == 'work_from_home' and furniture.type == 'desk':
                reason.reasons.append("positioned for work-from-home setup")
                reason.lifestyle_influences.append("work_from_home")
            elif lifestyle == 'yoga':
                reason.reasons.append("leaving floor space for yoga practice")
                reason.lifestyle_influences.append("yoga")
            elif lifestyle == 'reading' and furniture.type == 'chair':
                reason.reasons.append("creating reading corner")
                reason.lifestyle_influences.append("reading")
        
        # Aesthetic influences
        for aesthetic in intent.aesthetic_preferences:
            if aesthetic == 'cozy':
                reason.reasons.append("grouped for cozy atmosphere")
                reason.aesthetic_influences.append("cozy")
            elif aesthetic == 'minimalist':
                reason.reasons.append("spaced for minimalist aesthetic")
                reason.aesthetic_influences.append("minimalist")
        
        # User-specified constraints
        user_constraints = intent.constraints
        if user_constraints.get('near_window'):
            reason.reasons.append("as you requested near the window")
        if user_constraints.get('must_touch_wall'):
            reason.reasons.append("as you requested against the wall")
        
        # Record alternatives if provided
        if alternatives:
            reason.alternatives_considered = [
                f"position ({x:.1f}, {y:.1f})" for x, y in alternatives[:3]  # Limit to 3
            ]
        
        self.placement_reasons.append(reason)
        return reason
    
    def get_reasoning_for_furniture(
        self,
        furniture_id: Optional[str] = None,
        furniture_type: Optional[str] = None
    ) -> Optional[PlacementReason]:
        """Get reasoning for a specific furniture item"""
        for reason in self.placement_reasons:
            if furniture_id and reason.furniture_id == furniture_id:
                return reason
            if furniture_type and reason.furniture_type == furniture_type:
                return reason
        return None
    
    def get_all_reasoning(self) -> List[PlacementReason]:
        """Get all placement reasoning"""
        return self.placement_reasons.copy()
    
    def clear(self):
        """Clear all reasoning history"""
        self.placement_reasons = []
        self.decision_history = []


def example_usage():
    """Example of how ReasoningTracker works"""
    from nlp.intent_parser import IntentParser
    from core.furniture import Furniture
    
    parser = IntentParser()
    tracker = ReasoningTracker()
    
    intent = parser.parse("I work from home, so I need a desk near the window")
    desk = Furniture(id="desk_0", x=2.0, y=1.5, width=1.2, height=0.6, type="desk", rotation=0)
    
    constraints = {
        'near_window': True,
        'require_walkable': True,
        'quiet_zone': True
    }
    
    reason = tracker.record_placement(desk, intent, constraints)
    print(f"\nFurniture: {desk.type}")
    print(f"Reasons: {', '.join(reason.reasons)}")
    print(f"Lifestyle influences: {reason.lifestyle_influences}")


if __name__ == "__main__":
    example_usage()





