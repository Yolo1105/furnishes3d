"""
Explanation Generator - Generates human-readable explanations for layout choices.

Phase 7: Explains why furniture was placed where it was, linking decisions to
user constraints, lifestyle hints, aesthetic preferences, and room context.
"""

from typing import Dict, List, Optional, Any
from core.furniture import Furniture
from nlp.intent_parser import ParsedIntent
from nlp.reasoning_tracker import ReasoningTracker, PlacementReason
from nlp.context_manager import ContextManager


class ExplanationGenerator:
    """Generates explanations for layout choices"""
    
    def __init__(self, reasoning_tracker: Optional[ReasoningTracker] = None):
        """Initialize with optional reasoning tracker"""
        self.reasoning_tracker = reasoning_tracker or ReasoningTracker()
    
    def explain_layout(
        self,
        layout: List[Furniture],
        intent: ParsedIntent,
        room_config: Optional[Dict[str, Any]] = None,
        context: Optional[ContextManager] = None
    ) -> Dict[str, str]:
        """
        Generate explanations for each furniture item in the layout.
        
        Args:
            layout: List of placed furniture
            intent: User intent that influenced placement
            room_config: Optional room configuration
            context: Optional context manager
            
        Returns:
            Dictionary mapping furniture type to explanation string
        """
        explanations = {}
        
        for furniture in layout:
            # Get reasoning if available
            reason = self.reasoning_tracker.get_reasoning_for_furniture(
                furniture_id=furniture.id,
                furniture_type=furniture.type
            )
            
            if reason:
                # Use tracked reasoning
                explanation = self._format_reasoning(reason, intent)
            else:
                # Generate explanation from intent and constraints
                explanation = self._generate_explanation_from_intent(
                    furniture, intent, room_config, context
                )
            
            explanations[furniture.type] = explanation
        
        return explanations
    
    def _format_reasoning(
        self,
        reason: PlacementReason,
        intent: ParsedIntent
    ) -> str:
        """Format a PlacementReason into a human-readable explanation"""
        parts = []
        
        # Primary reasons
        if reason.reasons:
            parts.extend(reason.reasons[:2])  # Limit to 2 main reasons
        
        # Add context from user input
        if reason.lifestyle_influences:
            lifestyle = reason.lifestyle_influences[0]
            if lifestyle == 'work_from_home':
                parts.append("(you mentioned working from home)")
            elif lifestyle == 'yoga':
                parts.append("(you mentioned practicing yoga)")
        
        if reason.aesthetic_influences:
            aesthetic = reason.aesthetic_influences[0]
            parts.append(f"(you wanted a {aesthetic} style)")
        
        if not parts:
            return "placed according to your preferences"
        
        return ", ".join(parts)
    
    def _generate_explanation_from_intent(
        self,
        furniture: Furniture,
        intent: ParsedIntent,
        room_config: Optional[Dict[str, Any]],
        context: Optional[ContextManager]
    ) -> str:
        """Generate explanation from intent when reasoning not tracked"""
        parts = []
        
        # Check constraints
        constraints = intent.constraints
        
        if constraints.get('near_window'):
            parts.append("placed near the window for natural lighting")
        
        if constraints.get('must_touch_wall'):
            parts.append("against the wall to maximize space")
        
        if constraints.get('require_walkable'):
            parts.append("ensuring walkable access")
        
        # Check lifestyle
        if 'work_from_home' in intent.lifestyle_hints and furniture.type == 'desk':
            parts.append("positioned for your work-from-home setup")
        
        if 'yoga' in intent.lifestyle_hints:
            parts.append("leaving floor space for your yoga practice")
        
        if 'reading' in intent.lifestyle_hints and furniture.type in ['chair', 'bookshelf']:
            parts.append("creating your reading corner")
        
        # Check aesthetic
        if intent.aesthetic_preferences:
            aesthetic = intent.aesthetic_preferences[0]
            if aesthetic == 'cozy':
                parts.append("arranged for a cozy atmosphere")
            elif aesthetic == 'minimalist':
                parts.append("spaced for a minimalist aesthetic")
        
        # Check position
        if furniture.x < 1.0 or furniture.y < 1.0:
            parts.append("in the corner to maximize space")
        
        # Check if near door (avoidance)
        if room_config and room_config.get('doors'):
            door = room_config['doors'][0]
            door_x, door_y = door[0], door[1]
            dist = ((furniture.x - door_x)**2 + (furniture.y - door_y)**2)**0.5
            if dist > 2.0:
                parts.append("away from the door for privacy")
        
        if not parts:
            return "placed according to your preferences"
        
        return ", ".join(parts)
    
    def explain_furniture_placement(
        self,
        furniture: Furniture,
        intent: ParsedIntent,
        constraints: Dict[str, Any],
        room_config: Optional[Dict[str, Any]] = None
    ) -> str:
        """
        Generate explanation for a single furniture placement.
        
        This is called during generation to track reasoning.
        """
        # Record reasoning
        reason = self.reasoning_tracker.record_placement(
            furniture, intent, constraints
        )
        
        # Return formatted explanation
        return self._format_reasoning(reason, intent)
    
    def explain_why_not_feasible(
        self,
        furniture_type: str,
        constraint: str,
        room_config: Dict[str, Any],
        current_layout: List[Furniture]
    ) -> str:
        """
        Explain why a request is not feasible.
        
        Examples:
        - "A king bed won't fit with the current furniture"
        - "That corner is too small for a desk"
        """
        room_w = room_config.get("room_width", 10)
        room_h = room_config.get("room_height", 10)
        room_area = room_w * room_h
        
        if constraint == "too_large":
            return f"A {furniture_type} is too large for this room ({room_w:.1f}m x {room_h:.1f}m). Would you like to remove something or choose a smaller size?"
        
        if constraint == "corner_too_small":
            return f"That corner is too small for a {furniture_type}. I can place it along the wall instead, or would you prefer a different location?"
        
        if constraint == "no_space":
            occupied_area = sum(f.width * f.height for f in current_layout)
            available = room_area - occupied_area
            return f"There's not enough space for a {furniture_type}. Only {available:.1f}m² available. Would you like to remove something?"
        
        if constraint == "conflicts_with_existing":
            return f"A {furniture_type} would conflict with existing furniture. Would you like me to rearrange the layout?"
        
        return f"Unable to place {furniture_type} due to: {constraint}"


def example_usage():
    """Example of how ExplanationGenerator works"""
    from nlp.intent_parser import IntentParser
    from core.furniture import Furniture
    
    parser = IntentParser()
    generator = ExplanationGenerator()
    
    intent = parser.parse("I work from home, so I need a desk near the window")
    desk = Furniture(id="desk_0", x=2.0, y=1.5, width=1.2, height=0.6, type="desk", rotation=0)
    layout = [desk]
    
    explanations = generator.explain_layout(layout, intent)
    print(f"\nExplanations:")
    for f_type, explanation in explanations.items():
        print(f"  {f_type}: {explanation}")


if __name__ == "__main__":
    example_usage()





