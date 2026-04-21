"""
Refinement Handler - Handles iterative layout adjustments without full regeneration.

Supports:
- "Move the desk a bit to the left"
- "I don't like that, try something else"
- "Keep the bed but change everything else"
- "Go back to the previous version"
"""

from typing import Dict, List, Optional, Any, Tuple
from core.furniture import Furniture
from nlp.context_manager import ContextManager
from nlp.reference_resolver import ReferenceResolver
from nlp.intent_parser import ParsedIntent
from nlp.distance_interpreter import DistanceInterpreter
import copy
import math


class FeedbackType:
    """Types of user feedback"""
    APPROVE_ALL = "approve_all"
    APPROVE_SPECIFIC = "approve_specific"
    REJECT_SPECIFIC = "reject_specific"
    REJECT_AESTHETIC = "reject_aesthetic"
    REJECT_FUNCTIONAL = "reject_functional"
    REJECT_ALL = "reject_all"
    MODIFY_SPECIFIC = "modify_specific"
    SWAP = "swap"


class RefinementHandler:
    """Handles layout refinements and adjustments"""
    
    def __init__(self, context_manager: ContextManager, room_config: Dict[str, Any]):
        """Initialize with context and room configuration"""
        self.context = context_manager
        self.room_config = room_config
        self.resolver = ReferenceResolver(context_manager, room_config)
        self.distance_interpreter = DistanceInterpreter()
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 10)
    
    def classify_feedback(self, user_input: str) -> Tuple[FeedbackType, Optional[str], Optional[str]]:
        """
        Phase 9: Classify user feedback and extract reason.
        
        Returns:
            (feedback_type, target_furniture_type, reason)
        """
        text_lower = user_input.lower()
        
        # Approve all
        if any(kw in text_lower for kw in ['like it', 'perfect', 'good', 'great', 'love it', 'keep it']):
            return FeedbackType.APPROVE_ALL, None, None
        
        # Approve specific
        if any(kw in text_lower for kw in ['keep the', 'like the', 'the desk is good', 'bed is perfect']):
            # Try to extract furniture type
            for f_type in ['desk', 'bed', 'sofa', 'chair', 'table', 'wardrobe']:
                if f_type in text_lower:
                    return FeedbackType.APPROVE_SPECIFIC, f_type, None
        
        # Reject specific
        if any(kw in text_lower for kw in ['wrong', "don't like the", 'hate the', 'the desk is wrong']):
            for f_type in ['desk', 'bed', 'sofa', 'chair', 'table', 'wardrobe']:
                if f_type in text_lower:
                    reason = self._extract_rejection_reason(text_lower)
                    return FeedbackType.REJECT_SPECIFIC, f_type, reason
        
        # Reject aesthetic
        if any(kw in text_lower for kw in ['too cramped', 'feels empty', 'too cluttered', 'not cozy', 'too sparse']):
            reason = self._extract_rejection_reason(text_lower)
            return FeedbackType.REJECT_AESTHETIC, None, reason
        
        # Reject functional
        if any(kw in text_lower for kw in ["can't reach", 'not accessible', 'blocked', 'no space', 'too close']):
            reason = self._extract_rejection_reason(text_lower)
            return FeedbackType.REJECT_FUNCTIONAL, None, reason
        
        # Reject all
        if any(kw in text_lower for kw in ["don't like", 'try something different', 'start over', 'not right']):
            return FeedbackType.REJECT_ALL, None, None
        
        # Swap
        if any(kw in text_lower for kw in ['swap', 'exchange', 'switch']):
            return FeedbackType.SWAP, None, None
        
        return FeedbackType.MODIFY_SPECIFIC, None, None
    
    def _extract_rejection_reason(self, text: str) -> str:
        """Extract reason from negative feedback"""
        reasons = []
        
        if 'cramped' in text or 'tight' in text:
            reasons.append('too_cramped')
        if 'empty' in text or 'sparse' in text:
            reasons.append('too_sparse')
        if 'cluttered' in text:
            reasons.append('too_cluttered')
        if "can't reach" in text or 'inaccessible' in text:
            reasons.append('not_accessible')
        if 'blocked' in text:
            reasons.append('blocked')
        if 'too close' in text:
            reasons.append('too_close')
        
        return reasons[0] if reasons else 'unspecified'
    
    def handle_refinement(
        self,
        user_input: str,
        current_layout: List[Furniture]
    ) -> Dict[str, Any]:
        """
        Handle a refinement request.
        
        Returns:
            Dict with:
            - action: What to do
            - updated_layout: Modified layout (if applicable)
            - needs_regeneration: Whether full regeneration is needed
            - clarification_needed: Questions to ask
        """
        # Extract refinement intent (Phase 4: room_config now passed in constructor)
        intent = self.resolver.extract_refinement_intent(user_input)
        
        if intent['needs_clarification']:
            return {
                'action': 'clarify',
                'clarification_questions': intent['needs_clarification'],
                'needs_regeneration': False
            }
        
        action = intent['action']
        
        if action == 'move':
            return self._handle_move(intent, current_layout)
        elif action == 'remove':
            return self._handle_remove(intent, current_layout)
        elif action == 'keep':
            return self._handle_keep(intent, current_layout)
        elif action == 'regenerate':
            return self._handle_regenerate(intent, current_layout)
        elif action == 'change':
            return self._handle_change(intent, current_layout)
        else:
            return {
                'action': 'unknown',
                'needs_regeneration': True,
                'message': f"Unknown action: {action}"
            }
    
    def _handle_move(
        self,
        intent: Dict[str, Any],
        layout: List[Furniture]
    ) -> Dict[str, Any]:
        """Handle move action"""
        target = intent['target']
        if not target:
            return {
                'action': 'error',
                'needs_regeneration': False,
                'message': 'Could not identify furniture to move'
            }
        
        # Create updated layout
        updated_layout = copy.deepcopy(layout)
        target_in_layout = next(
            (f for f in updated_layout if f.id == target.id),
            None
        )
        
        if not target_in_layout:
            return {
                'action': 'error',
                'needs_regeneration': False,
                'message': 'Furniture not found in current layout'
            }
        
        # Calculate new position
        direction = intent['new_constraints'].get('direction')
        distance = intent['new_constraints'].get('distance', 'medium')
        spatial_ref = intent['spatial_ref']
        
        new_x, new_y = self._calculate_new_position(
            target_in_layout, direction, distance, spatial_ref
        )
        
        # Check if new position is valid
        if self._is_valid_position(target_in_layout, new_x, new_y, updated_layout):
            target_in_layout.x = new_x
            target_in_layout.y = new_y
            return {
                'action': 'move',
                'updated_layout': updated_layout,
                'needs_regeneration': False,
                'moved_furniture': target_in_layout.type,
                'new_position': (new_x, new_y)
            }
        else:
            # Position invalid, need to regenerate with constraints
            return {
                'action': 'move',
                'needs_regeneration': True,
                'new_constraints': {
                    target_in_layout.type: {
                        'preferred_position': spatial_ref or {},
                        'direction': direction
                    }
                },
                'message': 'New position conflicts with other furniture, regenerating...'
            }
    
    def _calculate_new_position(
        self,
        furniture: Furniture,
        direction: Optional[str],
        distance: str,
        spatial_ref: Optional[Dict[str, Any]]
    ) -> Tuple[float, float]:
        """Calculate new position based on direction/distance/spatial reference"""
        # Distance multipliers
        distance_mult = {
            'small': 0.5,
            'medium': 1.0,
            'large': 2.0
        }.get(distance, 1.0)
        
        new_x, new_y = furniture.x, furniture.y
        
        # Handle spatial reference (wall, corner)
        if spatial_ref:
            if spatial_ref.get('preferred_wall'):
                wall = spatial_ref['preferred_wall']
                if wall == 'left':
                    new_x = 0.1
                elif wall == 'right':
                    new_x = self.room_w - furniture.width - 0.1
                elif wall == 'top':
                    new_y = self.room_h - furniture.height - 0.1
                elif wall == 'bottom':
                    new_y = 0.1
            elif spatial_ref.get('preferred_position') == 'corner':
                corner = spatial_ref.get('corner', 'top-left')
                if corner == 'top-left':
                    new_x, new_y = 0.1, self.room_h - furniture.height - 0.1
                elif corner == 'top-right':
                    new_x, new_y = self.room_w - furniture.width - 0.1, self.room_h - furniture.height - 0.1
                elif corner == 'bottom-left':
                    new_x, new_y = 0.1, 0.1
                elif corner == 'bottom-right':
                    new_x, new_y = self.room_w - furniture.width - 0.1, 0.1
        
        # Handle direction
        elif direction:
            if direction == 'left':
                new_x = max(0.1, furniture.x - distance_mult)
            elif direction == 'right':
                new_x = min(self.room_w - furniture.width - 0.1, furniture.x + distance_mult)
            elif direction == 'up':
                new_y = min(self.room_h - furniture.height - 0.1, furniture.y + distance_mult)
            elif direction == 'down':
                new_y = max(0.1, furniture.y - distance_mult)
        
        return new_x, new_y
    
    def _is_valid_position(
        self,
        furniture: Furniture,
        x: float,
        y: float,
        layout: List[Furniture]
    ) -> bool:
        """Check if position is valid (no collisions, in bounds)"""
        # Check bounds
        if x < 0 or y < 0:
            return False
        if x + furniture.width > self.room_w:
            return False
        if y + furniture.height > self.room_h:
            return False
        
        # Check collisions (simplified - just bounding box)
        for other in layout:
            if other.id == furniture.id:
                continue
            
            if not (
                x + furniture.width <= other.x or
                x >= other.x + other.width or
                y + furniture.height <= other.y or
                y >= other.y + other.height
            ):
                return False
        
        return True
    
    def _handle_remove(
        self,
        intent: Dict[str, Any],
        layout: List[Furniture]
    ) -> Dict[str, Any]:
        """Handle remove action"""
        target = intent['target']
        if not target:
            return {
                'action': 'error',
                'needs_regeneration': False,
                'message': 'Could not identify furniture to remove'
            }
        
        updated_layout = [f for f in layout if f.id != target.id]
        
        return {
            'action': 'remove',
            'updated_layout': updated_layout,
            'needs_regeneration': False,
            'removed_furniture': target.type
        }
    
    def _handle_keep(
        self,
        intent: Dict[str, Any],
        layout: List[Furniture]
    ) -> Dict[str, Any]:
        """Handle keep action - preserve certain furniture during regeneration"""
        target = intent['target']
        if target:
            self.context.preserve_furniture([target.id])
        elif intent['target_type']:
            # Preserve all of this type
            matching = [f.id for f in layout if f.type == intent['target_type']]
            self.context.preserve_furniture(matching)
        
        return {
            'action': 'keep',
            'needs_regeneration': True,
            'preserved_furniture': self.context.get_preserved_furniture(),
            'message': 'Furniture preserved, regenerating rest...'
        }
    
    def _handle_regenerate(
        self,
        intent: Dict[str, Any],
        layout: List[Furniture]
    ) -> Dict[str, Any]:
        """Handle regenerate action"""
        return {
            'action': 'regenerate',
            'needs_regeneration': True,
            'message': 'Regenerating layout with different approach...'
        }
    
    def _handle_change(
        self,
        intent: Dict[str, Any],
        layout: List[Furniture]
    ) -> Dict[str, Any]:
        """Handle change action - modify constraints and regenerate"""
        return {
            'action': 'change',
            'needs_regeneration': True,
            'new_constraints': intent.get('new_constraints', {}),
            'message': 'Changing constraints and regenerating...'
        }


def example_usage():
    """Example of how RefinementHandler works"""
    from nlp.context_manager import ContextManager
    from core.furniture import Furniture
    
    context = ContextManager()
    room_config = {"room_width": 10, "room_height": 8}
    
    # Simulate layout
    desk = Furniture(id="desk_0", x=2.0, y=1.5, width=1.2, height=0.6, type="desk", rotation=0)
    bed = Furniture(id="bed_0", x=5.0, y=3.0, width=2.0, height=1.5, type="bed", rotation=0)
    context.current_layout = [desk, bed]
    
    handler = RefinementHandler(context, room_config)
    
    test_cases = [
        "Move the desk a bit to the left",
        "Remove the bed",
        "Keep the desk but change everything else"
    ]
    
    for test in test_cases:
        result = handler.handle_refinement(test, context.current_layout)
        print(f"\nInput: {test}")
        print(f"Action: {result['action']}")
        print(f"Needs regeneration: {result['needs_regeneration']}")


if __name__ == "__main__":
    example_usage()

