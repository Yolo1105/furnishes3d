"""
Implicit Constraint Inferer - Infers constraints that users don't explicitly mention.

This module handles:
- Furniture-specific implicit rules (bed → nightstand, desk → chair)
- Lifestyle-based implicit constraints
- Safety and accessibility constraints
"""

import yaml
import os
from typing import Dict, List, Optional, Any
from pathlib import Path
from nlp.intent_parser import ParsedIntent


class ImplicitConstraintInferer:
    """Infers implicit constraints from furniture types and lifestyle hints"""
    
    def __init__(self, lifestyle_profiles_path: Optional[str] = None):
        """Load lifestyle profiles configuration"""
        if lifestyle_profiles_path is None:
            config_dir = Path(__file__).parent.parent / "configs"
            lifestyle_profiles_path = config_dir / "lifestyle_profiles.yaml"
        
        self.profiles = self._load_profiles(lifestyle_profiles_path)
    
    def _load_profiles(self, path: Path) -> Dict[str, Any]:
        """Load lifestyle profiles from YAML"""
        if not os.path.exists(path):
            print(f"⚠️  Lifestyle profiles not found at {path}, using defaults")
            return self._get_default_profiles()
        
        with open(path, 'r', encoding='utf-8') as f:
            data = yaml.safe_load(f)
        return data
    
    def _get_default_profiles(self) -> Dict[str, Any]:
        """Fallback default profiles if file doesn't exist"""
        return {
            'lifestyle_profiles': {},
            'furniture_implicit_constraints': {
                'bed': {
                    'always_add': [{'type': 'nightstand', 'count': 1}],
                    'constraints': {'must_touch_wall': True, 'require_walkable': True}
                },
                'desk': {
                    'always_add': [{'type': 'chair', 'count': 1}],
                    'constraints': {'require_walkable': True}
                }
            }
        }
    
    def infer_furniture(self, intent: ParsedIntent) -> List[Dict[str, Any]]:
        """
        Infer additional furniture that should be added based on:
        1. Furniture-specific rules (bed → nightstand)
        2. Lifestyle profiles (work_from_home → desk + chair)
        
        Returns list of furniture items to add
        """
        inferred = []
        
        # Check if user explicitly mentioned they're reorganizing (might not want implicit additions)
        user_text = intent.raw_text.lower() if intent.raw_text else ''
        is_reorganizing = any(word in user_text for word in ['reorganiz', 'rearrang', 'existing', 'have', 'already'])
        
        # 1. Furniture-specific implicit furniture
        # Only add if user didn't explicitly mention they're reorganizing with existing furniture
        for furniture in intent.furniture:
            f_type = furniture['type']
            implicit = self._get_furniture_implicit_furniture(f_type)
            
            # If reorganizing, be more conservative - only add if it's really needed
            # (e.g., desk always needs chair, but bed might not need nightstand if user didn't ask)
            if is_reorganizing and f_type == 'bed':
                # Skip nightstand if user is reorganizing - they might already have what they need
                implicit = [f for f in implicit if f['type'] != 'nightstand']
            
            inferred.extend(implicit)
        
        # 2. Lifestyle-based furniture
        for lifestyle in intent.lifestyle_hints:
            lifestyle_furniture = self._get_lifestyle_furniture(lifestyle)
            inferred.extend(lifestyle_furniture)
        
        # Remove duplicates (same type already mentioned)
        existing_types = {f['type'] for f in intent.furniture}
        inferred = [f for f in inferred if f['type'] not in existing_types]
        
        return inferred
    
    def infer_constraints(self, furniture_type: str, intent: ParsedIntent) -> Dict[str, Any]:
        """
        Infer constraints for a specific furniture type based on:
        1. Furniture-specific implicit constraints
        2. Lifestyle-based constraints
        3. Safety and accessibility rules
        
        Returns dictionary of inferred constraints
        """
        constraints = {}
        
        # 1. Furniture-specific constraints
        furniture_constraints = self._get_furniture_implicit_constraints(furniture_type)
        constraints.update(furniture_constraints)
        
        # 2. Lifestyle-based constraints
        for lifestyle in intent.lifestyle_hints:
            lifestyle_constraints = self._get_lifestyle_constraints_for_furniture(
                lifestyle, furniture_type
            )
            constraints.update(lifestyle_constraints)
        
        # 3. Safety constraints (if child/pet in lifestyle)
        if 'child' in intent.lifestyle_hints or 'pet' in intent.lifestyle_hints:
            safety_constraints = self._get_safety_constraints(furniture_type)
            constraints.update(safety_constraints)
        
        return constraints
    
    def _get_furniture_implicit_furniture(self, f_type: str) -> List[Dict[str, Any]]:
        """Get furniture that should always be added with this type"""
        implicit_rules = self.profiles.get('furniture_implicit_constraints', {})
        furniture_config = implicit_rules.get(f_type, {})
        always_add = furniture_config.get('always_add', [])
        
        # Convert to standard format
        result = []
        for item in always_add:
            result.append({
                'type': item['type'],
                'count': item.get('count', 1),
                'confidence': 'inferred',
                'source': f'implicit_with_{f_type}',
                'constraints': item.get('constraints', {})
            })
        
        return result
    
    def _get_furniture_implicit_constraints(self, f_type: str) -> Dict[str, Any]:
        """Get constraints that are always true for this furniture type"""
        implicit_rules = self.profiles.get('furniture_implicit_constraints', {})
        furniture_config = implicit_rules.get(f_type, {})
        return furniture_config.get('constraints', {})
    
    def _get_lifestyle_furniture(self, lifestyle: str) -> List[Dict[str, Any]]:
        """Get furniture inferred from lifestyle"""
        lifestyle_profiles = self.profiles.get('lifestyle_profiles', {})
        profile = lifestyle_profiles.get(lifestyle, {})
        furniture_list = profile.get('furniture', [])
        
        # Convert to standard format
        result = []
        for item in furniture_list:
            result.append({
                'type': item['type'],
                'count': item.get('count', 1),
                'priority': item.get('priority', 'medium'),
                'confidence': 'inferred',
                'source': f'lifestyle_{lifestyle}',
                'constraints': item.get('constraints', {})
            })
        
        return result
    
    def _get_lifestyle_constraints_for_furniture(
        self, lifestyle: str, furniture_type: str
    ) -> Dict[str, Any]:
        """Get lifestyle-based constraints for specific furniture"""
        lifestyle_profiles = self.profiles.get('lifestyle_profiles', {})
        profile = lifestyle_profiles.get(lifestyle, {})
        furniture_list = profile.get('furniture', [])
        
        # Find matching furniture in profile
        for item in furniture_list:
            if item.get('type') == furniture_type:
                return item.get('constraints', {})
        
        # Check implicit constraints from lifestyle
        implicit = profile.get('implicit_constraints', {})
        return self._convert_implicit_to_constraints(implicit, furniture_type)
    
    def _convert_implicit_to_constraints(
        self, implicit: Dict[str, Any], furniture_type: str
    ) -> Dict[str, Any]:
        """Convert implicit lifestyle constraints to furniture-specific constraints"""
        constraints = {}
        
        if implicit.get('preserve_floor_space'):
            if furniture_type in ['sofa', 'bed', 'desk']:
                constraints['require_walkable'] = True
        
        if implicit.get('good_lighting_required'):
            if furniture_type in ['desk', 'chair']:
                constraints['near_window'] = True
                constraints['require_lighting'] = True
        
        if implicit.get('quiet_zone'):
            if furniture_type in ['desk', 'bed']:
                constraints['quiet_zone'] = True
                constraints['min_door_distance'] = 2.0
        
        if implicit.get('clear_floor_space'):
            constraints['preserve_floor_space'] = True
        
        return constraints
    
    def _get_safety_constraints(self, furniture_type: str) -> Dict[str, Any]:
        """Get safety constraints for furniture when children/pets are present"""
        constraints = {}
        
        # Tall furniture that could tip
        tall_furniture = ['bookshelf', 'wardrobe', 'tv_stand']
        if furniture_type in tall_furniture:
            constraints['must_touch_wall'] = True  # More stable
            constraints['stable_placement'] = True
        
        # Avoid sharp corners
        if furniture_type in ['table', 'desk', 'coffee_table']:
            constraints['rounded_corners_preferred'] = True
        
        # Ensure walkability for safety
        constraints['require_walkable'] = True
        
        return constraints
    
    def get_room_zones(self, intent: ParsedIntent) -> List[Dict[str, Any]]:
        """Get room zones inferred from lifestyle"""
        zones = []
        
        for lifestyle in intent.lifestyle_hints:
            lifestyle_profiles = self.profiles.get('lifestyle_profiles', {})
            profile = lifestyle_profiles.get(lifestyle, {})
            profile_zones = profile.get('room_zones', [])
            zones.extend(profile_zones)
        
        return zones


def example_usage():
    """Example of how ImplicitConstraintInferer works"""
    from nlp.intent_parser import IntentParser
    
    parser = IntentParser()
    inferer = ImplicitConstraintInferer()
    
    examples = [
        "I need a bed",
        "I work from home, so I need a desk",
        "I have a toddler and need a bed"
    ]
    
    for example in examples:
        intent = parser.parse(example)
        
        # Infer additional furniture
        inferred_furniture = inferer.infer_furniture(intent)
        print(f"\nInput: {example}")
        print(f"Inferred furniture: {[f['type'] for f in inferred_furniture]}")
        
        # Infer constraints for each furniture
        for furniture in intent.furniture:
            constraints = inferer.infer_constraints(furniture['type'], intent)
            print(f"  {furniture['type']} constraints: {constraints}")


if __name__ == "__main__":
    example_usage()


