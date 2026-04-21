"""
Constraint Extractor - Converts natural language constraints to structured format.

Handles vague spatial language and converts it to constraints compatible with
the existing furniture_plan.yaml format.
"""

from typing import Dict, List, Optional, Any
from nlp.intent_parser import ParsedIntent
from nlp.implicit_constraint_inferer import ImplicitConstraintInferer
from nlp.aesthetic_translator import AestheticTranslator, StyleConstraintGenerator


class ConstraintExtractor:
    """Extract and structure constraints from natural language"""
    
    def __init__(self):
        """Initialize with implicit constraint inferer and aesthetic translator"""
        self.inferer = ImplicitConstraintInferer()
        self.aesthetic_translator = AestheticTranslator()
        self.style_generator = StyleConstraintGenerator(self.aesthetic_translator)
    
    # Distance interpretations
    DISTANCE_MAPPINGS = {
        'not too close': {'min': 1.5, 'max': None},
        'too close': {'min': None, 'max': 0.5},
        'right next to': {'min': 0.0, 'max': 0.3},
        'close to': {'min': 0.0, 'max': 1.0},
        'near': {'min': 0.0, 'max': 2.0},
        'far from': {'min': 2.0, 'max': None},
        'somewhere in between': {'min': 1.0, 'max': 3.0},
    }
    
    def extract_constraints(self, intent: ParsedIntent, room_config: Optional[Dict] = None) -> Dict[str, Any]:
        """
        Convert parsed intent constraints to structured format compatible with
        furniture_plan.yaml.
        
        Args:
            intent: ParsedIntent with extracted constraints
            room_config: Room configuration for context (windows, doors, etc.)
            
        Returns:
            Dictionary of constraints in structured format
        """
        structured = {}
        
        # Process each furniture item's constraints
        for furniture in intent.furniture:
            f_type = furniture['type']
            constraints = self._build_furniture_constraints(f_type, intent, room_config)
            structured[f_type] = constraints
        
        return structured
    
    def _build_furniture_constraints(self, f_type: str, intent: ParsedIntent, room_config: Optional[Dict]) -> Dict[str, Any]:
        """Build constraints for a specific furniture type"""
        constraints = {}
        
        # Extract constraints from intent
        intent_constraints = intent.constraints
        
        # Must touch wall
        if intent_constraints.get('must_touch_wall'):
            constraints['must_touch_wall'] = True
        
        # Near window
        if intent_constraints.get('near_window'):
            constraints['near_window'] = True
            # If room has windows, we can be more specific
            if room_config and room_config.get('windows'):
                constraints['preferred_window'] = room_config['windows'][0]  # Default to first window
        
        # Avoid door zone
        if intent_constraints.get('avoid_door_zone') or intent_constraints.get('min_door_distance'):
            constraints['avoid_door_zone'] = True
            if intent_constraints.get('min_door_distance'):
                constraints['min_door_distance'] = intent_constraints['min_door_distance']
        
        # Must face
        if intent_constraints.get('must_face'):
            constraints['must_face'] = intent_constraints['must_face']
        
        # Preferred position
        if intent_constraints.get('preferred_position'):
            constraints['preferred_position'] = intent_constraints['preferred_position']
        
        # Walkability
        if intent_constraints.get('require_walkable'):
            constraints['require_walkable'] = True
        
        # Add lifestyle-based constraints (using new inferer)
        lifestyle_constraints = self.inferer.infer_constraints(f_type, intent)
        constraints.update(lifestyle_constraints)
        
        # Phase 6: Add aesthetic-based constraints
        if intent.aesthetic_preferences:
            for aesthetic_style in intent.aesthetic_preferences:
                aesthetic_constraints = self.style_generator.generate_spacing_constraints(
                    aesthetic_style, room_config
                )
                # Apply aesthetic spacing to this furniture
                if 'min_spacing' in aesthetic_constraints:
                    constraints['aesthetic_min_spacing'] = aesthetic_constraints['min_spacing']
                if 'target_density' in aesthetic_constraints:
                    constraints['aesthetic_density'] = aesthetic_constraints['target_density']
        
        # Add implicit constraints based on furniture type (using new inferer)
        implicit = self.inferer._get_furniture_implicit_constraints(f_type)
        constraints.update(implicit)
        
        return constraints
    
    
    def to_furniture_plan_format(self, intent: ParsedIntent, room_config: Optional[Dict] = None) -> Dict[str, Any]:
        """
        Convert intent to furniture_plan.yaml format.
        
        This is the main integration point with the existing system.
        """
        from nlp.furniture_extractor import FurnitureExtractor
        
        # Expand furniture first
        extractor = FurnitureExtractor()
        intent = extractor.expand_furniture(intent)
        
        # Add implicit furniture (Phase 2 enhancement)
        inferred_furniture = self.inferer.infer_furniture(intent)
        intent.furniture.extend(inferred_furniture)
        
        # Phase 6: Apply aesthetic constraints to furniture plan
        if intent.aesthetic_preferences:
            furniture_plan = self.aesthetic_translator.apply_aesthetic_constraints(
                intent, furniture_plan, room_config
            )
        
        # Extract constraints
        constraints_dict = self.extract_constraints(intent, room_config)
        
        # Build furniture_list in YAML format
        furniture_list = []
        for furniture in intent.furniture:
            f_type = furniture['type']
            count = furniture.get('count', 1)
            
            for i in range(count):
                item = {
                    'instance_id': f"{f_type}_{i}",
                    'type': f_type,
                    'spec': {
                        'width': 1.0,  # Default, should come from furniture_rules.json
                        'height': 1.0,
                    },
                    'constraints': constraints_dict.get(f_type, {})
                }
                furniture_list.append(item)
        
        return {
            'furniture_list': furniture_list,
            'metadata': {
                'source': 'natural_language',
                'lifestyle_hints': intent.lifestyle_hints,
                'needs_clarification': intent.needs_clarification,
            }
        }


def example_usage():
    """Example of converting natural language to furniture_plan format"""
    from nlp.intent_parser import IntentParser
    from core.config_loader import ConfigLoader
    
    parser = IntentParser()
    extractor = ConstraintExtractor()  # Now an instance, not class method
    
    user_input = "I work from home, so I need a desk near the window and a bed"
    room_config = ConfigLoader.get_room_config()
    
    intent = parser.parse(user_input)
    furniture_plan = extractor.to_furniture_plan_format(intent, room_config)
    
    print(f"\nInput: {user_input}")
    print(f"\nFurniture Plan:")
    import yaml
    print(yaml.dump(furniture_plan, default_flow_style=False))


if __name__ == "__main__":
    example_usage()

