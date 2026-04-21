"""
Furniture Extractor - Maps ambiguous terms to specific furniture types.

Handles cases where users say things like:
- "I need a place to work" → desk
- "Seating for guests" → sofa + chairs
- "Storage" → wardrobe/bookshelf

Phase 9: Now loads vocabulary from YAML configuration files.
"""

import yaml
from pathlib import Path
from typing import Dict, List, Optional
from nlp.intent_parser import ParsedIntent


class FurnitureExtractor:
    """Extract and resolve furniture types from ambiguous descriptions"""
    
    _vocabulary_loaded = False
    _ambiguous_mappings = None
    _compounds = None
    _ambiguous_terms = None
    _lifestyle_furniture = None
    
    @classmethod
    def _load_vocabulary(cls):
        """Load vocabulary from YAML configuration files"""
        if cls._vocabulary_loaded:
            return
        
        config_dir = Path(__file__).parent.parent / "configs"
        vocab_path = config_dir / "furniture_vocabulary.yaml"
        
        # Load furniture vocabulary
        if vocab_path.exists():
            with open(vocab_path, 'r', encoding='utf-8') as f:
                vocab = yaml.safe_load(f)
                compounds = vocab.get('compounds', {})
                
                # Build ambiguous mappings from compounds and synonyms
                cls._ambiguous_mappings = {}
                for term, data in compounds.items():
                    items = data.get('items', [])
                    # Convert compound name to searchable terms
                    search_terms = term.replace('_', ' ').split()
                    for search_term in search_terms:
                        cls._ambiguous_mappings[search_term] = items
                        cls._ambiguous_mappings[term] = items
                
                # Add direct ambiguous mappings
                ambiguous = vocab.get('ambiguous', {})
                cls._ambiguous_terms = ambiguous
                
                # Also build from synonyms for backward compatibility
                synonyms = vocab.get('synonyms', {})
                for f_type, keyword_list in synonyms.items():
                    for keyword in keyword_list:
                        if keyword != f_type:  # Don't map to itself
                            if keyword not in cls._ambiguous_mappings:
                                cls._ambiguous_mappings[keyword] = [f_type]
                            else:
                                if f_type not in cls._ambiguous_mappings[keyword]:
                                    cls._ambiguous_mappings[keyword].append(f_type)
        else:
            # Fallback to hardcoded
            cls._ambiguous_mappings = {
                'work': ['desk', 'chair'],
                'workspace': ['desk', 'chair'],
                'office': ['desk', 'chair'],
                'place to work': ['desk', 'chair'],
                'working area': ['desk', 'chair'],
                'seating': ['sofa'],
                'seating for guests': ['sofa', 'chair'],
                'place to sit': ['sofa'],
                'couch': ['sofa'],
                'storage': ['wardrobe'],
                'place to store': ['wardrobe'],
                'closet': ['wardrobe'],
                'dresser': ['wardrobe'],
                'reading': ['chair', 'bookshelf'],
                'reading corner': ['chair', 'bookshelf', 'lamp'],
                'reading nook': ['chair', 'bookshelf'],
                'dining': ['table', 'chair'],
                'eating': ['table', 'chair'],
                'dinner': ['table', 'chair'],
                'entertainment': ['tv_stand', 'sofa'],
                'tv area': ['tv_stand', 'sofa'],
                'media': ['tv_stand'],
                'sleep': ['bed', 'nightstand'],
                'sleeping': ['bed', 'nightstand'],
                'bedroom': ['bed', 'nightstand', 'wardrobe'],
            }
            cls._ambiguous_terms = {}
        
        # Lifestyle → furniture mappings (still hardcoded, could be moved to YAML)
        cls._lifestyle_furniture = {
            'work_from_home': ['desk', 'chair', 'lamp'],
            'yoga': [],
            'entertaining': ['sofa', 'coffee_table', 'chair'],
            'reading': ['chair', 'bookshelf', 'lamp'],
            'gaming': ['desk', 'chair', 'tv_stand'],
            'pet': [],
            'child': [],
        }
        
        cls._vocabulary_loaded = True
    
    @classmethod
    def expand_furniture(cls, intent: ParsedIntent) -> ParsedIntent:
        """
        Expand ambiguous furniture references into specific types.
        
        Args:
            intent: ParsedIntent with potentially ambiguous furniture
            
        Returns:
            Updated ParsedIntent with resolved furniture types
        """
        cls._load_vocabulary()
        expanded_furniture = []
        
        # Process explicitly mentioned furniture
        for item in intent.furniture:
            if item.get('confidence') == 'high':
                expanded_furniture.append(item)
            else:
                # Try to resolve ambiguous furniture
                resolved = cls._resolve_ambiguous(item)
                expanded_furniture.extend(resolved)
        
        # Add furniture based on lifestyle hints
        lifestyle_furniture = cls._lifestyle_furniture or cls.LIFESTYLE_FURNITURE
        for lifestyle in intent.lifestyle_hints:
            furniture_list = lifestyle_furniture.get(lifestyle, [])
            for f_type in furniture_list:
                # Check if already mentioned
                if not any(f['type'] == f_type for f in expanded_furniture):
                    expanded_furniture.append({
                        'type': f_type,
                        'mentioned_as': lifestyle,
                        'count': 1,
                        'confidence': 'inferred',
                        'source': 'lifestyle'
                    })
        
        # Add implicit furniture (e.g., bed → nightstand)
        expanded_furniture = cls._add_implicit_furniture(expanded_furniture)
        
        intent.furniture = expanded_furniture
        return intent
    
    @classmethod
    def _resolve_ambiguous(cls, item: Dict) -> List[Dict]:
        """Resolve a single ambiguous furniture item"""
        mentioned = item.get('mentioned_as', '').lower()
        ambiguous_mappings = cls._ambiguous_mappings or cls.AMBIGUOUS_MAPPINGS
        
        # Check ambiguous mappings
        for ambiguous_term, furniture_types in ambiguous_mappings.items():
            if ambiguous_term in mentioned:
                resolved = []
                for f_type in furniture_types:
                    resolved.append({
                        'type': f_type,
                        'mentioned_as': mentioned,
                        'count': item.get('count', 1),
                        'confidence': 'resolved',
                        'source': 'ambiguous_mapping'
                    })
                return resolved
        
        # If can't resolve, return as-is (will need clarification)
        return [item]
    
    @classmethod
    def _add_implicit_furniture(cls, furniture: List[Dict]) -> List[Dict]:
        """Add furniture that's typically needed with mentioned items
        
        Note: This is now handled by ImplicitConstraintInferer in Phase 2,
        but kept here for backward compatibility.
        """
        # This method is deprecated in favor of ImplicitConstraintInferer
        # but kept for backward compatibility
        return furniture


def example_usage():
    """Example of how FurnitureExtractor works"""
    from nlp.intent_parser import IntentParser
    
    parser = IntentParser()
    extractor = FurnitureExtractor()
    
    examples = [
        "I need a place to work",
        "I want seating for guests",
        "I need a bed and storage"
    ]
    
    for example in examples:
        intent = parser.parse(example)
        intent = extractor.expand_furniture(intent)
        print(f"\nInput: {example}")
        print(f"Expanded furniture: {[f['type'] for f in intent.furniture]}")


if __name__ == "__main__":
    example_usage()

