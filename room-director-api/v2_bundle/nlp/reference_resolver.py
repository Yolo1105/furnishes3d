"""
Reference Resolver - Resolves pronouns and spatial references in user input.

Handles cases like:
- "Move the desk" → which desk?
- "That corner" → which corner?
- "The other wall" → which wall is "other"?
- "It" → what is "it"?
"""

import re
from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture
from nlp.context_manager import ContextManager
from nlp.spatial_resolver import SpatialResolver
from nlp.distance_interpreter import DistanceInterpreter


class ReferenceResolver:
    """Resolves references in natural language to concrete entities"""
    
    # Reference patterns
    PRONOUNS = ['it', 'that', 'this', 'the one', 'them', 'those', 'these']
    SPATIAL_REFERENCES = [
        'corner', 'wall', 'side', 'area', 'spot', 'place', 'location',
        'the other', 'that corner', 'this wall', 'over there'
    ]
    FURNITURE_REFERENCES = [
        r'the\s+(\w+)',  # "the desk"
        r'that\s+(\w+)',  # "that bed"
        r'this\s+(\w+)',  # "this sofa"
    ]
    
    def __init__(self, context_manager: ContextManager, room_config: Dict[str, Any]):
        """Initialize with context manager and room config for reference resolution"""
        self.context = context_manager
        self.room_config = room_config
        self.spatial_resolver = SpatialResolver(context_manager, room_config)
        self.distance_interpreter = DistanceInterpreter()
    
    def resolve_furniture_reference(
        self,
        text: str,
        furniture_type_hint: Optional[str] = None
    ) -> Optional[Furniture]:
        """
        Resolve a furniture reference in text.
        
        Examples:
        - "the desk" → find desk
        - "that bed" → find bed
        - "it" → find most recently mentioned
        - "move this" → find most recent if type hint provided
        """
        text = text.lower().strip()
        
        # Check for pronouns
        for pronoun in self.PRONOUNS:
            if pronoun in text:
                return self.context.find_furniture_by_reference(
                    pronoun, furniture_type_hint
                )
        
        # Check for "the [type]" pattern
        match = re.search(r'the\s+(\w+)', text)
        if match:
            f_type = match.group(1)
            return self.context.find_furniture_by_reference(f"the {f_type}")
        
        # Check for "that/this [type]" pattern
        match = re.search(r'(?:that|this)\s+(\w+)', text)
        if match:
            f_type = match.group(1)
            return self.context.find_furniture_by_reference(f"that {f_type}")
        
        # Direct type mention
        if furniture_type_hint:
            return self.context.find_furniture_by_reference(
                furniture_type_hint, furniture_type_hint
            )
        
        return None
    
    def resolve_spatial_reference(
        self,
        text: str,
        furniture_type: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Resolve spatial references to concrete locations.
        
        Phase 4: Now uses enhanced SpatialResolver with room context.
        
        Examples:
        - "the corner" → infers from context or asks
        - "the other wall" → opposite wall from current reference
        - "near the window" → finds window and calculates position
        """
        text = text.lower().strip()
        
        # Delegate to SpatialResolver
        if 'corner' in text:
            return self.spatial_resolver.resolve_corner(text, furniture_type)
        elif 'wall' in text:
            return self.spatial_resolver.resolve_wall(text, furniture_type)
        elif 'window' in text:
            return self.spatial_resolver.resolve_near_window(text, furniture_type)
        elif 'center' in text or 'middle' in text:
            return self.spatial_resolver.resolve_center(text)
        elif any(phrase in text for phrase in ['over there', 'somewhere', 'anywhere']):
            return {
                'needs_clarification': 'Could you be more specific about the location?'
            }
        
        return None
    
    def extract_refinement_intent(
        self,
        text: str
    ) -> Dict[str, Any]:
        """
        Extract refinement intent from text.
        
        Returns dict with:
        - action: "move", "remove", "change", "keep", etc.
        - target: Furniture object or type
        - new_constraints: Updated constraints
        - spatial_ref: Resolved spatial reference
        """
        text_lower = text.lower()
        result = {
            'action': None,
            'target': None,
            'target_type': None,
            'new_constraints': {},
            'spatial_ref': None,
            'needs_clarification': []
        }
        
        # Detect action
        if any(word in text_lower for word in ['move', 'shift', 'relocate']):
            result['action'] = 'move'
        elif any(word in text_lower for word in ['remove', 'delete', 'take away']):
            result['action'] = 'remove'
        elif any(word in text_lower for word in ['change', 'modify', 'adjust']):
            result['action'] = 'change'
        elif any(word in text_lower for word in ['keep', 'preserve', 'maintain']):
            result['action'] = 'keep'
        elif any(word in text_lower for word in ['try again', 'regenerate', 'redo']):
            result['action'] = 'regenerate'
        else:
            result['action'] = 'modify'  # Default
        
        # Extract furniture type hint
        furniture_types = ['bed', 'desk', 'sofa', 'chair', 'table', 'wardrobe', 'bookshelf']
        for f_type in furniture_types:
            if f_type in text_lower:
                result['target_type'] = f_type
                break
        
        # Resolve furniture reference
        result['target'] = self.resolve_furniture_reference(
            text, result['target_type']
        )
        
        # Resolve spatial reference (Phase 4: enhanced with room context)
        result['spatial_ref'] = self.resolve_spatial_reference(text, result['target_type'])
        
        # Interpret distance terms
        if result['spatial_ref']:
            distance_info = self.distance_interpreter.interpret(
                text, result['target_type']
            )
            if distance_info:
                result['new_constraints'].update(distance_info)
        
        # Extract direction/distance modifiers
        if 'left' in text_lower:
            result['new_constraints']['direction'] = 'left'
        elif 'right' in text_lower:
            result['new_constraints']['direction'] = 'right'
        elif 'up' in text_lower or 'north' in text_lower:
            result['new_constraints']['direction'] = 'up'
        elif 'down' in text_lower or 'south' in text_lower:
            result['new_constraints']['direction'] = 'down'
        
        if 'a bit' in text_lower or 'slightly' in text_lower:
            result['new_constraints']['distance'] = 'small'
        elif 'much' in text_lower or 'far' in text_lower:
            result['new_constraints']['distance'] = 'large'
        
        # Check for clarification needs
        if result['spatial_ref'] and result['spatial_ref'].get('needs_clarification'):
            result['needs_clarification'].append(
                result['spatial_ref']['needs_clarification']
            )
        
        if not result['target'] and result['action'] in ['move', 'remove', 'change']:
            result['needs_clarification'].append(
                f"What should I {result['action']}? (Couldn't identify the furniture)"
            )
        
        return result


def example_usage():
    """Example of how ReferenceResolver works"""
    from nlp.context_manager import ContextManager
    from core.furniture import Furniture
    
    context = ContextManager()
    resolver = ReferenceResolver(context)
    
    # Simulate having a desk in context
    desk = Furniture(id="desk_0", x=2.0, y=1.5, width=1.2, height=0.6, type="desk", rotation=0)
    context.current_layout = [desk]
    
    room_config = {"room_width": 10, "room_height": 8}
    
    # Test references
    test_cases = [
        "Move the desk",
        "Move it to the other wall",
        "Put that in the corner",
        "Move this a bit to the left"
    ]
    
    for test in test_cases:
        intent = resolver.extract_refinement_intent(test)
        print(f"\nInput: {test}")
        print(f"Action: {intent['action']}")
        print(f"Target: {intent['target'].type if intent['target'] else 'None'}")
        print(f"Spatial ref: {intent['spatial_ref']}")


if __name__ == "__main__":
    example_usage()

