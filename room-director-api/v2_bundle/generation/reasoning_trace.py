"""
Reasoning Trace - Logs placement decisions and rationale.

Phase 9: Tracks why furniture was placed where it was.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum


class DecisionReason(Enum):
    """Types of reasons for placement decisions"""
    FOCAL_POINT = "focal_point"
    PROXIMITY = "proximity"
    LIGHT_QUALITY = "light_quality"
    TRAFFIC_FLOW = "traffic_flow"
    AESTHETIC = "aesthetic"
    ARCHETYPE = "archetype"
    OUTLET = "outlet"
    RELATIONSHIP = "relationship"
    CONSTRAINT = "constraint"
    USER_PREFERENCE = "user_preference"


@dataclass
class RejectedAlternative:
    """A rejected alternative position"""
    position: Tuple[float, float]
    rotation: int
    reason: str
    score: float


@dataclass
class PlacementReason:
    """Reasoning for a placement decision"""
    furniture_id: str
    furniture_type: str
    chosen_position: Tuple[float, float]
    chosen_rotation: int
    primary_reasons: List[str]
    rejected_alternatives: List[RejectedAlternative] = field(default_factory=list)
    trade_offs: List[str] = field(default_factory=list)
    timestamp: datetime = field(default_factory=datetime.now)


class ReasoningTracker:
    """Tracks reasoning for placement decisions"""
    
    def __init__(self):
        """Initialize reasoning tracker"""
        self.placement_reasons: List[PlacementReason] = []
        self.current_decision: Optional[PlacementReason] = None
    
    def start_placement(
        self,
        furniture_id: str,
        furniture_type: str
    ):
        """Start tracking a placement decision"""
        self.current_decision = PlacementReason(
            furniture_id=furniture_id,
            furniture_type=furniture_type,
            chosen_position=(0, 0),
            chosen_rotation=0,
            primary_reasons=[]
        )
    
    def record_chosen_position(
        self,
        position: Tuple[float, float],
        rotation: int,
        reasons: List[str]
    ):
        """Record the chosen position and reasons"""
        if self.current_decision:
            self.current_decision.chosen_position = position
            self.current_decision.chosen_rotation = rotation
            self.current_decision.primary_reasons = reasons
    
    def record_rejected_alternative(
        self,
        position: Tuple[float, float],
        rotation: int,
        reason: str,
        score: float
    ):
        """Record a rejected alternative"""
        if self.current_decision:
            self.current_decision.rejected_alternatives.append(
                RejectedAlternative(
                    position=position,
                    rotation=rotation,
                    reason=reason,
                    score=score
                )
            )
    
    def record_trade_off(self, trade_off: str):
        """Record a trade-off made"""
        if self.current_decision:
            self.current_decision.trade_offs.append(trade_off)
    
    def finalize_placement(self):
        """Finalize the current placement decision"""
        if self.current_decision:
            self.placement_reasons.append(self.current_decision)
            self.current_decision = None
    
    def get_reasoning_for_furniture(self, furniture_id: str) -> Optional[PlacementReason]:
        """Get reasoning for a specific furniture item"""
        for reason in self.placement_reasons:
            if reason.furniture_id == furniture_id:
                return reason
        return None
    
    def generate_explanation(self, furniture_id: str) -> str:
        """Generate human-readable explanation for a placement"""
        reason = self.get_reasoning_for_furniture(furniture_id)
        
        if not reason:
            return f"No reasoning available for {furniture_id}"
        
        explanation_parts = []
        
        # Primary reasons
        if reason.primary_reasons:
            explanation_parts.append(f"I placed the {reason.furniture_type} at ({reason.chosen_position[0]:.1f}, {reason.chosen_position[1]:.1f}) because:")
            for primary_reason in reason.primary_reasons:
                explanation_parts.append(f"  - {primary_reason}")
        
        # Trade-offs
        if reason.trade_offs:
            explanation_parts.append("Trade-offs made:")
            for trade_off in reason.trade_offs:
                explanation_parts.append(f"  - {trade_off}")
        
        # Rejected alternatives
        if reason.rejected_alternatives:
            explanation_parts.append("I considered other positions but rejected them:")
            for alt in reason.rejected_alternatives[:3]:  # Show first 3
                explanation_parts.append(
                    f"  - Position ({alt.position[0]:.1f}, {alt.position[1]:.1f}): {alt.reason}"
                )
        
        return "\n".join(explanation_parts) if explanation_parts else f"Placed {reason.furniture_type} at ({reason.chosen_position[0]:.1f}, {reason.chosen_position[1]:.1f})"
    
    def get_all_reasoning(self) -> List[PlacementReason]:
        """Get all placement reasoning"""
        return self.placement_reasons.copy()
    
    def export_reasoning(self) -> List[Dict[str, Any]]:
        """Export reasoning as dictionary for JSON serialization"""
        return [
            {
                "furniture_id": r.furniture_id,
                "furniture_type": r.furniture_type,
                "chosen_position": list(r.chosen_position),
                "chosen_rotation": r.chosen_rotation,
                "primary_reasons": r.primary_reasons,
                "rejected_alternatives": [
                    {
                        "position": list(alt.position),
                        "rotation": alt.rotation,
                        "reason": alt.reason,
                        "score": alt.score
                    }
                    for alt in r.rejected_alternatives
                ],
                "trade_offs": r.trade_offs,
                "timestamp": r.timestamp.isoformat()
            }
            for r in self.placement_reasons
        ]


def example_usage():
    """Example of reasoning tracking"""
    tracker = ReasoningTracker()
    
    # Start tracking
    tracker.start_placement("desk_1", "desk")
    
    # Record reasons
    tracker.record_chosen_position(
        (3.0, 2.0), 0,
        ["Near window for natural light", "Close to outlet for power"]
    )
    
    # Record rejected alternatives
    tracker.record_rejected_alternative(
        (1.0, 4.0), 0,
        "Would block wardrobe doors",
        0.3
    )
    
    # Record trade-off
    tracker.record_trade_off("Slightly further from window than ideal to maintain walkway")
    
    # Finalize
    tracker.finalize_placement()
    
    # Generate explanation
    explanation = tracker.generate_explanation("desk_1")
    print(explanation)


if __name__ == "__main__":
    example_usage()





