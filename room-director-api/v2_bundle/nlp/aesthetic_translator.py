"""
Aesthetic Translator - Translates aesthetic style preferences into spacing and placement rules.

Phase 6: Converts vague aesthetic terms ("cozy", "minimalist") into measurable constraints
that affect furniture spacing, density, grouping, and arrangement.
"""

import yaml
import os
from typing import Dict, List, Optional, Any
from pathlib import Path
from nlp.intent_parser import ParsedIntent


class AestheticTranslator:
    """Translates aesthetic preferences to layout constraints"""
    
    def __init__(self, aesthetic_profiles_path: Optional[str] = None):
        """Initialize with aesthetic profiles"""
        if aesthetic_profiles_path is None:
            config_dir = Path(__file__).parent.parent / "configs"
            aesthetic_profiles_path = config_dir / "aesthetic_profiles.yaml"
        
        self.profiles = self._load_profiles(aesthetic_profiles_path)
        self.style_keywords = self.profiles.get('style_keywords', {})
    
    def _load_profiles(self, path: Path) -> Dict[str, Any]:
        """Load aesthetic profiles from YAML"""
        if not os.path.exists(path):
            print(f"⚠️  Aesthetic profiles not found at {path}, using defaults")
            return self._get_default_profiles()
        
        with open(path, 'r', encoding='utf-8') as f:
            data = yaml.safe_load(f)
        return data
    
    def _get_default_profiles(self) -> Dict[str, Any]:
        """Fallback default profiles"""
        return {
            'aesthetic_profiles': {
                'minimalist': {
                    'spacing_rules': {'min_spacing': 1.5, 'max_furniture_density': 0.3},
                    'placement_preferences': {'alignment': 'strict'}
                },
                'cozy': {
                    'spacing_rules': {'min_spacing': 0.8, 'max_furniture_density': 0.6},
                    'placement_preferences': {'conversation_circles': True}
                }
            },
            'style_keywords': {
                'minimalist': ['minimalist', 'minimal', 'clean'],
                'cozy': ['cozy', 'warm', 'comfortable']
            }
        }
    
    def detect_aesthetic_preferences(self, intent: ParsedIntent) -> List[str]:
        """
        Detect aesthetic style preferences from intent.
        
        Returns:
            List of detected aesthetic styles
        """
        # Check lifestyle hints (some lifestyles imply aesthetics)
        detected = []
        
        # Check for aesthetic keywords in furniture/constraints
        # This would need access to original text, so we'll check intent fields
        
        # For now, return empty - aesthetic detection would need text analysis
        # This can be enhanced in the future
        return detected
    
    def translate_style(
        self,
        style: str,
        room_config: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Translate an aesthetic style to layout constraints.
        
        Args:
            style: Aesthetic style name (e.g., "minimalist", "cozy")
            room_config: Optional room config for room-specific adjustments
            
        Returns:
            Dictionary of constraints and preferences
        """
        style_lower = style.lower().strip()
        
        # Find matching profile
        profiles = self.profiles.get('aesthetic_profiles', {})
        profile = None
        
        # Direct match
        if style_lower in profiles:
            profile = profiles[style_lower]
        else:
            # Check keyword mappings
            for profile_name, keywords in self.style_keywords.items():
                if any(kw in style_lower for kw in keywords):
                    profile = profiles.get(profile_name)
                    break
        
        if not profile:
            # Default to moderate spacing
            return {
                'spacing_rules': {'min_spacing': 1.0, 'max_furniture_density': 0.5},
                'placement_preferences': {}
            }
        
        # Extract constraints
        constraints = {
            'spacing_rules': profile.get('spacing_rules', {}),
            'placement_preferences': profile.get('placement_preferences', {}),
            'furniture_constraints': profile.get('furniture_constraints', {}),
            'visual_style': profile.get('visual_style', {})
        }
        
        # Adjust for room size if provided
        if room_config:
            constraints = self._adjust_for_room_size(constraints, room_config)
        
        return constraints
    
    def _adjust_for_room_size(
        self,
        constraints: Dict[str, Any],
        room_config: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Adjust spacing rules based on room size"""
        room_w = room_config.get("room_width", 10)
        room_h = room_config.get("room_height", 10)
        room_area = room_w * room_h
        
        spacing_rules = constraints.get('spacing_rules', {})
        
        # Adjust min_spacing for very small or very large rooms
        if room_area < 20:  # Very small room
            min_spacing = spacing_rules.get('min_spacing', 1.0)
            spacing_rules['min_spacing'] = min_spacing * 0.7  # Reduce spacing
        elif room_area > 150:  # Very large room
            min_spacing = spacing_rules.get('min_spacing', 1.0)
            spacing_rules['min_spacing'] = min_spacing * 1.3  # Increase spacing
        
        constraints['spacing_rules'] = spacing_rules
        return constraints
    
    def apply_aesthetic_constraints(
        self,
        intent: ParsedIntent,
        furniture_plan: Dict[str, Any],
        room_config: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Apply aesthetic constraints to furniture plan.
        
        Args:
            intent: ParsedIntent (may contain aesthetic hints)
            furniture_plan: Furniture plan to modify
            room_config: Optional room configuration
            
        Returns:
            Updated furniture plan with aesthetic constraints
        """
        # Detect aesthetic preferences from intent
        # For now, we'll check if user mentioned style terms
        # This could be enhanced to extract from intent.lifestyle_hints or new field
        
        # Check for aesthetic keywords in constraints or furniture descriptions
        aesthetic_styles = []
        
        # This is a simplified version - in practice, you'd extract from user input
        # For now, return unmodified if no aesthetic detected
        if not aesthetic_styles:
            return furniture_plan
        
        # Apply first detected style (could combine multiple in future)
        style = aesthetic_styles[0]
        aesthetic_constraints = self.translate_style(style, room_config)
        
        # Add aesthetic constraints to furniture plan metadata
        furniture_plan['aesthetic_constraints'] = aesthetic_constraints
        furniture_plan['aesthetic_style'] = style
        
        return furniture_plan


class StyleConstraintGenerator:
    """Generates specific constraints from aesthetic styles"""
    
    def __init__(self, aesthetic_translator: AestheticTranslator):
        """Initialize with aesthetic translator"""
        self.translator = aesthetic_translator
    
    def generate_spacing_constraints(
        self,
        style: str,
        room_config: Optional[Dict[str, Any]] = None
    ) -> Dict[str, float]:
        """Generate spacing constraints from style"""
        aesthetic = self.translator.translate_style(style, room_config)
        spacing = aesthetic.get('spacing_rules', {})
        
        return {
            'min_spacing': spacing.get('min_spacing', 1.0),
            'max_spacing': spacing.get('max_spacing', 3.0),
            'target_density': 1.0 - spacing.get('max_furniture_density', 0.5),
            'comfortable_spacing': spacing.get('comfortable_spacing', 1.0)
        }
    
    def generate_placement_constraints(
        self,
        style: str
    ) -> Dict[str, Any]:
        """Generate placement preferences from style"""
        aesthetic = self.translator.translate_style(style)
        placement = aesthetic.get('placement_preferences', {})
        
        return {
            'alignment': placement.get('alignment', 'moderate'),
            'symmetry': placement.get('symmetry', 'none'),
            'grouping': placement.get('furniture_grouping', False),
            'conversation_circles': placement.get('conversation_circles', False),
            'empty_zones': placement.get('empty_zones', 0)
        }
    
    def generate_furniture_constraints(
        self,
        style: str
    ) -> Dict[str, Any]:
        """Generate furniture-specific constraints from style"""
        aesthetic = self.translator.translate_style(style)
        furniture = aesthetic.get('furniture_constraints', {})
        
        return {
            'max_count': furniture.get('max_furniture_count', None),
            'prefer_grouping': furniture.get('grouping_bonus', 0) > 0,
            'avoid_clustering': furniture.get('avoid_clustering', False)
        }


def example_usage():
    """Example of how AestheticTranslator works"""
    translator = AestheticTranslator()
    generator = StyleConstraintGenerator(translator)
    
    test_styles = ["minimalist", "cozy", "open and airy", "feng shui"]
    
    for style in test_styles:
        aesthetic = translator.translate_style(style)
        spacing = generator.generate_spacing_constraints(style)
        placement = generator.generate_placement_constraints(style)
        
        print(f"\nStyle: {style}")
        print(f"  Spacing: min={spacing['min_spacing']}m, density={1-spacing['target_density']:.1%}")
        print(f"  Placement: alignment={placement['alignment']}, grouping={placement['grouping']}")


if __name__ == "__main__":
    example_usage()





