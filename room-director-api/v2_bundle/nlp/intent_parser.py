"""
Intent Parser - Extracts structured intent from natural language input.

This is the foundation of the NLP layer. It identifies:
- Furniture types mentioned
- Constraints and preferences
- Negations and exclusions
- Spatial relationships

Phase 9: Now loads vocabulary from YAML configuration files.
"""

import re
import yaml
from pathlib import Path
from typing import Dict, List, Optional, Any
from dataclasses import dataclass, field
from enum import Enum


class IntentType(Enum):
    """Types of user intents"""
    PLACE = "place"
    MOVE = "move"
    REMOVE = "remove"
    REPLACE = "replace"
    QUERY_FEASIBILITY = "query_feasibility"
    QUERY_OPTIONS = "query_options"
    DESCRIBE_LIFESTYLE = "describe_lifestyle"
    DESCRIBE_AESTHETIC = "describe_aesthetic"
    GIVE_FEEDBACK_POSITIVE = "give_feedback_positive"
    GIVE_FEEDBACK_NEGATIVE = "give_feedback_negative"
    REQUEST_EXPLANATION = "request_explanation"
    UNDO = "undo"
    START_OVER = "start_over"
    UNKNOWN = "unknown"


class Sentiment(Enum):
    """Sentiment about current state"""
    POSITIVE = "positive"
    NEGATIVE = "negative"
    NEUTRAL = "neutral"


@dataclass
class ParsedIntent:
    """Structured representation of user intent"""
    # Phase 9: Enhanced structure
    raw_text: str = ""
    intent: IntentType = IntentType.UNKNOWN
    sentiment: Sentiment = Sentiment.NEUTRAL
    
    furniture: List[Dict[str, Any]] = field(default_factory=list)
    constraints: Dict[str, Any] = field(default_factory=dict)
    lifestyle_hints: List[str] = field(default_factory=list)
    aesthetic_preferences: List[str] = field(default_factory=list)  # Phase 6
    spatial_references: List[str] = field(default_factory=list)
    negations: List[str] = field(default_factory=list)
    
    # Phase 9: Enhanced modifiers
    modifiers: Dict[str, Any] = field(default_factory=dict)  # size, quantity, style
    
    ambiguous: bool = False
    needs_clarification: List[str] = field(default_factory=list)


class IntentParser:
    """Parse natural language into structured furniture placement intent"""
    
    _vocabulary_loaded = False
    _furniture_keywords = None
    _constraint_keywords = None
    _lifestyle_keywords = None
    _aesthetic_keywords = None
    
    @classmethod
    def _load_vocabulary(cls):
        """Load vocabulary from YAML configuration files"""
        if cls._vocabulary_loaded:
            return
        
        config_dir = Path(__file__).parent.parent / "configs"
        vocab_path = config_dir / "furniture_vocabulary.yaml"
        spatial_path = config_dir / "spatial_vocabulary.yaml"
        
        # Load furniture vocabulary
        if vocab_path.exists():
            with open(vocab_path, 'r', encoding='utf-8') as f:
                vocab = yaml.safe_load(f)
                cls._furniture_keywords = vocab.get('synonyms', {})
        else:
            # Fallback to hardcoded if YAML doesn't exist
            cls._furniture_keywords = {
                'bed': ['bed', 'sleep', 'sleeping', 'mattress', 'queen bed', 'king bed', 'twin bed'],
                'desk': ['desk', 'workspace', 'work area', 'office', 'workstation', 'writing desk'],
                'sofa': ['sofa', 'couch', 'settee', 'loveseat', 'sectional'],
                'chair': ['chair', 'seating', 'armchair', 'dining chair', 'office chair'],
                'table': ['table', 'dining table', 'coffee table', 'side table', 'end table'],
                'wardrobe': ['wardrobe', 'closet', 'armoire', 'dresser', 'storage'],
                'bookshelf': ['bookshelf', 'shelf', 'bookcase', 'shelving'],
                'tv_stand': ['tv stand', 'entertainment center', 'tv cabinet', 'media console'],
                'nightstand': ['nightstand', 'bedside table', 'night table'],
                'coffee_table': ['coffee table', 'center table'],
                'dining_set': ['dining set', 'dining table and chairs'],
            }
        
        # Load spatial vocabulary for constraint keywords
        if spatial_path.exists():
            with open(spatial_path, 'r', encoding='utf-8') as f:
                spatial = yaml.safe_load(f)
                relations = spatial.get('relations', {})
                cls._constraint_keywords = {
                    'near': relations.get('near', {}).get('keywords', ['near', 'next to', 'beside', 'close to', 'by']),
                    'away_from': relations.get('away_from', {}).get('keywords', ['away from', 'far from', 'not near', 'distant from']),
                    'corner': relations.get('corner', {}).get('keywords', ['corner', 'in the corner', 'corner area']),
                    'wall': relations.get('touching', {}).get('keywords', ['against wall', 'on wall', 'touching wall', 'by wall', 'wall-mounted']),
                    'window': ['window', 'near window', 'by window', 'facing window'],
                    'door': ['door', 'near door', 'by door', 'away from door', 'not blocking door'],
                    'center': relations.get('center', {}).get('keywords', ['center', 'centered', 'middle', 'in the middle']),
                    'facing': relations.get('facing', {}).get('keywords', ['facing', 'toward', 'pointing at', 'oriented toward']),
                }
        else:
            # Fallback to hardcoded
            cls._constraint_keywords = {
                'near': ['near', 'next to', 'beside', 'close to', 'by'],
                'away_from': ['away from', 'far from', 'not near', 'distant from'],
                'corner': ['corner', 'in the corner', 'corner area'],
                'wall': ['against wall', 'on wall', 'touching wall', 'by wall', 'wall-mounted'],
                'window': ['window', 'near window', 'by window', 'facing window'],
                'door': ['door', 'near door', 'by door', 'away from door', 'not blocking door'],
                'center': ['center', 'centered', 'middle', 'in the middle'],
                'facing': ['facing', 'toward', 'pointing at', 'oriented toward'],
            }
        
        # Lifestyle keywords (still hardcoded, could be moved to YAML)
        cls._lifestyle_keywords = {
            'work_from_home': ['work from home', 'remote work', 'wfh', 'working from home', 'home office'],
            'yoga': ['yoga', 'meditation', 'exercise', 'workout'],
            'entertaining': ['entertain', 'host', 'guests', 'dinner party', 'social'],
            'reading': ['reading', 'read', 'book', 'reading corner', 'reading nook'],
            'gaming': ['gaming', 'game', 'gamer', 'play games'],
            'pet': ['pet', 'dog', 'cat', 'animal'],
            'child': ['child', 'kid', 'toddler', 'baby', 'children'],
        }
        
        # Aesthetic keywords (still hardcoded, could be moved to YAML)
        cls._aesthetic_keywords = {
            'minimalist': ['minimalist', 'minimal', 'clean', 'simple', 'uncluttered', 'sparse'],
            'cozy': ['cozy', 'cosy', 'warm', 'inviting', 'comfortable', 'intimate', 'snug'],
            'modern': ['modern', 'contemporary', 'sleek', 'sleek design', 'current'],
            'traditional': ['traditional', 'classic', 'formal', 'conventional', 'timeless'],
            'eclectic': ['eclectic', 'mixed', 'varied', 'diverse', 'creative'],
            'open_and_airy': ['open', 'airy', 'spacious', 'breathable', 'roomy', 'uncluttered space'],
            'feng_shui': ['feng shui', 'fengshui', 'harmonious', 'balanced energy', 'good energy flow'],
            'scandinavian': ['scandinavian', 'scandi', 'hygge', 'nordic', 'danish style'],
            'industrial': ['industrial', 'urban', 'loft', 'warehouse style', 'raw'],
        }
        
        cls._vocabulary_loaded = True
    
    @classmethod
    def get_furniture_keywords(cls):
        """Get furniture keywords, loading from YAML if needed"""
        cls._load_vocabulary()
        return cls._furniture_keywords
    
    @classmethod
    def get_constraint_keywords(cls):
        """Get constraint keywords, loading from YAML if needed"""
        cls._load_vocabulary()
        return cls._constraint_keywords
    
    @classmethod
    def get_lifestyle_keywords(cls):
        """Get lifestyle keywords"""
        cls._load_vocabulary()
        return cls._lifestyle_keywords
    
    @classmethod
    def get_aesthetic_keywords(cls):
        """Get aesthetic keywords"""
        cls._load_vocabulary()
        return cls._aesthetic_keywords
    
    # Constraint keywords
    CONSTRAINT_KEYWORDS = {
        'near': ['near', 'next to', 'beside', 'close to', 'by'],
        'away_from': ['away from', 'far from', 'not near', 'distant from'],
        'corner': ['corner', 'in the corner', 'corner area'],
        'wall': ['against wall', 'on wall', 'touching wall', 'by wall', 'wall-mounted'],
        'window': ['window', 'near window', 'by window', 'facing window'],
        'door': ['door', 'near door', 'by door', 'away from door', 'not blocking door'],
        'center': ['center', 'centered', 'middle', 'in the middle'],
        'facing': ['facing', 'toward', 'pointing at', 'oriented toward'],
    }
    
    # Lifestyle indicators
    LIFESTYLE_KEYWORDS = {
        'work_from_home': ['work from home', 'remote work', 'wfh', 'working from home', 'home office'],
        'yoga': ['yoga', 'meditation', 'exercise', 'workout'],
        'entertaining': ['entertain', 'host', 'guests', 'dinner party', 'social'],
        'reading': ['reading', 'read', 'book', 'reading corner', 'reading nook'],
        'gaming': ['gaming', 'game', 'gamer', 'play games'],
        'pet': ['pet', 'dog', 'cat', 'animal'],
        'child': ['child', 'kid', 'toddler', 'baby', 'children'],
    }
    
    # Aesthetic style keywords (Phase 6)
    AESTHETIC_KEYWORDS = {
        'minimalist': ['minimalist', 'minimal', 'clean', 'simple', 'uncluttered', 'sparse'],
        'cozy': ['cozy', 'cosy', 'warm', 'inviting', 'comfortable', 'intimate', 'snug'],
        'modern': ['modern', 'contemporary', 'sleek', 'sleek design', 'current'],
        'traditional': ['traditional', 'classic', 'formal', 'conventional', 'timeless'],
        'eclectic': ['eclectic', 'mixed', 'varied', 'diverse', 'creative'],
        'open_and_airy': ['open', 'airy', 'spacious', 'breathable', 'roomy', 'uncluttered space'],
        'feng_shui': ['feng shui', 'fengshui', 'harmonious', 'balanced energy', 'good energy flow'],
        'scandinavian': ['scandinavian', 'scandi', 'hygge', 'nordic', 'danish style'],
        'industrial': ['industrial', 'urban', 'loft', 'warehouse style', 'raw'],
    }
    
    # Negation patterns
    NEGATION_PATTERNS = [
        r'\bnot\s+(?:near|close|by|against)\b',
        r'\bno\s+(?:bed|desk|sofa)\b',
        r'\bavoid\b',
        r'\bdon\'?t\s+(?:want|like|need)\b',
        r'\banything\s+but\b',
        r'\bexcept\b',
    ]
    
    @classmethod
    def parse(cls, user_input: str, context: Optional[Dict] = None) -> ParsedIntent:
        """
        Parse natural language input into structured intent.
        
        Args:
            user_input: Natural language string from user
            context: Optional conversation context (for reference resolution)
            
        Returns:
            ParsedIntent object with extracted information
        """
        # Ensure vocabulary is loaded
        cls._load_vocabulary()
        
        user_input = user_input.lower().strip()
        intent = ParsedIntent()
        intent.raw_text = user_input
        
        # Phase 9: Classify intent using dedicated classifier
        from nlp.intent_classifier import IntentClassifier
        intent.intent = IntentClassifier.get_primary_intent(user_input)
        
        # Phase 9: Detect sentiment
        intent.sentiment = cls._detect_sentiment(user_input)
        
        # Extract furniture types
        intent.furniture = cls._extract_furniture(user_input)
        
        # Phase 9: Extract modifiers
        intent.modifiers = cls._extract_modifiers(user_input)
        
        # Extract constraints
        intent.constraints = cls._extract_constraints(user_input)
        
        # Extract lifestyle hints
        intent.lifestyle_hints = cls._extract_lifestyle(user_input)
        
        # Phase 6: Extract aesthetic preferences
        intent.aesthetic_preferences = cls._extract_aesthetic_preferences(user_input)
        
        # Extract spatial references
        intent.spatial_references = cls._extract_spatial_references(user_input)
        
        # Extract negations
        intent.negations = cls._extract_negations(user_input)
        
        # Check for ambiguity
        intent.ambiguous = cls._check_ambiguity(intent)
        intent.needs_clarification = cls._identify_clarification_needs(intent)
        
        return intent
    
    @classmethod
    def _extract_furniture(cls, text: str) -> List[Dict[str, Any]]:
        """Extract furniture types mentioned in text"""
        furniture = []
        keywords = cls._furniture_keywords or cls.FURNITURE_KEYWORDS
        
        for f_type, keyword_list in keywords.items():
            for keyword in keyword_list:
                # Match both singular and plural forms
                pattern = r'\b' + re.escape(keyword) + r's?\b'
                if re.search(pattern, text, re.IGNORECASE):
                    # Extract count if mentioned (handles both "four chairs" and "4 chairs")
                    count = cls._extract_count(text, keyword)
                    
                    furniture.append({
                        'type': f_type,
                        'mentioned_as': keyword,
                        'count': count,
                        'confidence': 'high' if keyword == f_type else 'medium'
                    })
                    break  # Only match once per type
        
        # Handle ambiguous furniture requests
        if 'seating' in text or 'place to sit' in text:
            furniture.append({
                'type': 'sofa',  # Default, but might need clarification
                'mentioned_as': 'seating',
                'count': 1,
                'confidence': 'low',
                'needs_clarification': 'What type of seating? (sofa, chairs, etc.)'
            })
        
        if 'storage' in text or 'place to store' in text:
            furniture.append({
                'type': 'wardrobe',  # Default
                'mentioned_as': 'storage',
                'count': 1,
                'confidence': 'low',
                'needs_clarification': 'What type of storage? (wardrobe, bookshelf, etc.)'
            })
        
        if 'work' in text or 'workspace' in text or 'place to work' in text:
            furniture.append({
                'type': 'desk',
                'mentioned_as': 'workspace',
                'count': 1,
                'confidence': 'high'
            })
        
        return furniture
    
    @classmethod
    def _extract_count(cls, text: str, keyword: str) -> int:
        """Extract count/number if mentioned"""
        # Look for patterns like "two beds", "3 chairs", "four chairs", etc.
        # First try digit patterns: "4 chairs", "3 beds"
        pattern = r'(\d+)\s+' + re.escape(keyword)
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            return int(match.group(1))
        
        # Handle plural form: "4 chairs" when keyword is "chair"
        plural_keyword = keyword + 's' if not keyword.endswith('s') else keyword
        pattern_plural = r'(\d+)\s+' + re.escape(plural_keyword)
        match = re.search(pattern_plural, text, re.IGNORECASE)
        if match:
            return int(match.group(1))
        
        # Handle word numbers: "four chairs", "two beds", "three tables"
        word_numbers = {
            'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
            'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10
        }
        for word, num in word_numbers.items():
            # Match "four chairs" or "four chair"
            pattern_word = r'\b' + word + r'\s+' + re.escape(keyword)
            pattern_word_plural = r'\b' + word + r'\s+' + re.escape(plural_keyword)
            if re.search(pattern_word, text, re.IGNORECASE) or re.search(pattern_word_plural, text, re.IGNORECASE):
                return num
        
        # Check for "a", "an", "one"
        if re.search(r'\b(?:a|an|one)\s+' + re.escape(keyword), text, re.IGNORECASE):
            return 1
        
        # Default to 1 if not specified
        return 1
    
    @classmethod
    def _extract_constraints(cls, text: str) -> Dict[str, Any]:
        """Extract spatial and placement constraints"""
        constraints = {}
        constraint_keywords = cls._constraint_keywords or cls.CONSTRAINT_KEYWORDS
        
        # Near/next to
        near_keywords = [kw for kw in constraint_keywords.get('near', []) if isinstance(kw, str)]
        if near_keywords and any(re.search(r'\b' + kw + r'\b', text) for kw in near_keywords):
            # Try to extract what it should be near
            if 'window' in text:
                constraints['near_window'] = True
            if 'door' in text:
                constraints['near_door'] = True
            # Generic "near" - will need clarification
            if 'near' in text and 'window' not in text and 'door' not in text:
                constraints['near_something'] = True
                constraints['needs_clarification'] = 'What should it be near?'
        
        # Away from
        away_keywords = [kw for kw in constraint_keywords.get('away_from', []) if isinstance(kw, str)]
        if away_keywords and any(re.search(r'\b' + kw + r'\b', text) for kw in away_keywords):
            if 'door' in text:
                constraints['avoid_door_zone'] = True
                constraints['min_door_distance'] = 1.5  # Default
        
        # Corner
        if 'corner' in text:
            constraints['preferred_position'] = 'corner'
            constraints['needs_clarification'] = 'Which corner? (top-left, top-right, etc.)'
        
        # Wall
        wall_keywords = [kw for kw in constraint_keywords.get('wall', []) if isinstance(kw, str)]
        if wall_keywords and any(re.search(r'\b' + kw + r'\b', text) for kw in wall_keywords):
            constraints['must_touch_wall'] = True
        
        # Window
        if 'window' in text:
            if 'near' in text or 'by' in text:
                constraints['near_window'] = True
            if 'facing' in text:
                constraints['must_face'] = 'window'
        
        # Center
        if 'center' in text or 'middle' in text:
            constraints['preferred_position'] = 'center'
            constraints['needs_clarification'] = 'Centered on which wall or in the room?'
        
        # Facing
        if 'facing' in text or 'toward' in text:
            # Try to extract what it should face
            if 'window' in text:
                constraints['must_face'] = 'window'
            elif 'tv' in text or 'television' in text:
                constraints['must_face'] = 'tv'
            else:
                constraints['must_face'] = True
                constraints['needs_clarification'] = 'Facing what?'
        
        # Walkability (implicit but important)
        if 'walk' in text or 'path' in text or 'accessible' in text:
            constraints['require_walkable'] = True
        
        return constraints
    
    @classmethod
    def _extract_lifestyle(cls, text: str) -> List[str]:
        """Extract lifestyle indicators"""
        lifestyle = []
        lifestyle_keywords = cls._lifestyle_keywords or cls.LIFESTYLE_KEYWORDS
        
        for lifestyle_type, keywords in lifestyle_keywords.items():
            if any(kw in text for kw in keywords):
                lifestyle.append(lifestyle_type)
        
        return lifestyle
    
    @classmethod
    def _extract_aesthetic_preferences(cls, text: str) -> List[str]:
        """Extract aesthetic style preferences (Phase 6)"""
        aesthetics = []
        aesthetic_keywords = cls._aesthetic_keywords or cls.AESTHETIC_KEYWORDS
        
        for aesthetic_type, keywords in aesthetic_keywords.items():
            if any(kw in text for kw in keywords):
                aesthetics.append(aesthetic_type)
        
        return aesthetics
    
    @classmethod
    def _extract_spatial_references(cls, text: str) -> List[str]:
        """Extract vague spatial references that need resolution"""
        references = []
        
        vague_patterns = [
            r'\bover\s+there\b',
            r'\bthat\s+(?:corner|wall|area|spot)\b',
            r'\bthe\s+other\s+(?:wall|side|corner)\b',
            r'\bsomewhere\s+(?:in|around|near)\b',
        ]
        
        for pattern in vague_patterns:
            if re.search(pattern, text, re.IGNORECASE):
                references.append(pattern)
        
        return references
    
    @classmethod
    def _extract_negations(cls, text: str) -> List[str]:
        """Extract negations and exclusions"""
        negations = []
        
        for pattern in cls.NEGATION_PATTERNS:
            matches = re.findall(pattern, text, re.IGNORECASE)
            negations.extend(matches)
        
        return negations
    
    @classmethod
    def _check_ambiguity(cls, intent: ParsedIntent) -> bool:
        """Check if intent is ambiguous"""
        if not intent.furniture:
            return True
        
        if intent.spatial_references:
            return True
        
        if any('needs_clarification' in f.get('needs_clarification', '') for f in intent.furniture):
            return True
        
        if any('needs_clarification' in str(v) for v in intent.constraints.values()):
            return True
        
        return False
    
    @classmethod
    def _identify_clarification_needs(cls, intent: ParsedIntent) -> List[str]:
        """Identify what needs clarification"""
        needs = []
        
        for furniture in intent.furniture:
            if furniture.get('confidence') == 'low':
                needs.append(furniture.get('needs_clarification', 'What type of furniture?'))
        
        for key, value in intent.constraints.items():
            if isinstance(value, dict) and value.get('needs_clarification'):
                needs.append(value['needs_clarification'])
            elif key == 'needs_clarification':
                needs.append(value)
        
        if intent.spatial_references:
            needs.append("Could you be more specific about the location? (e.g., 'top-left corner', 'wall with window')")
        
        return needs
    
    @classmethod
    def _classify_intent(cls, text: str) -> IntentType:
        """Classify the user's intent"""
        text_lower = text.lower()
        
        # Check for explicit intent keywords
        if any(kw in text_lower for kw in ['move', 'shift', 'relocate', 'adjust']):
            return IntentType.MOVE
        if any(kw in text_lower for kw in ['remove', 'get rid of', 'delete', 'take away', "don't want"]):
            return IntentType.REMOVE
        if any(kw in text_lower for kw in ['swap', 'replace', 'instead of', 'use a']):
            return IntentType.REPLACE
        if any(kw in text_lower for kw in ['would', 'can', 'fit', 'feasible', 'possible']):
            return IntentType.QUERY_FEASIBILITY
        if any(kw in text_lower for kw in ['options', 'alternatives', 'what if', 'show me']):
            return IntentType.QUERY_OPTIONS
        if any(kw in text_lower for kw in ['work from home', 'yoga', 'entertain', 'reading', 'gaming']):
            return IntentType.DESCRIBE_LIFESTYLE
        if any(kw in text_lower for kw in ['cozy', 'minimalist', 'modern', 'style', 'aesthetic']):
            return IntentType.DESCRIBE_AESTHETIC
        if any(kw in text_lower for kw in ['like', 'love', 'perfect', 'good', 'keep']):
            return IntentType.GIVE_FEEDBACK_POSITIVE
        if any(kw in text_lower for kw in ["don't like", 'hate', 'wrong', 'bad', 'too cramped']):
            return IntentType.GIVE_FEEDBACK_NEGATIVE
        if any(kw in text_lower for kw in ['why', 'explain', 'reason', 'because']):
            return IntentType.REQUEST_EXPLANATION
        if any(kw in text_lower for kw in ['undo', 'go back', 'previous', 'revert']):
            return IntentType.UNDO
        if any(kw in text_lower for kw in ['start over', 'reset', 'new layout', 'fresh']):
            return IntentType.START_OVER
        
        # Default: PLACE if furniture is mentioned
        if any(kw in text_lower for kw in ['need', 'want', 'add', 'put', 'place', 'desk', 'bed', 'sofa']):
            return IntentType.PLACE
        
        return IntentType.UNKNOWN
    
    @classmethod
    def _detect_sentiment(cls, text: str) -> Sentiment:
        """Detect sentiment about current state"""
        text_lower = text.lower()
        
        positive_words = ['like', 'love', 'perfect', 'good', 'great', 'nice', 'excellent', 'wonderful']
        negative_words = ["don't like", 'hate', 'wrong', 'bad', 'terrible', 'awful', 'horrible', 'dislike']
        
        if any(word in text_lower for word in positive_words):
            return Sentiment.POSITIVE
        if any(word in text_lower for word in negative_words):
            return Sentiment.NEGATIVE
        
        return Sentiment.NEUTRAL
    
    @classmethod
    def _extract_modifiers(cls, text: str) -> Dict[str, Any]:
        """Extract modifiers (size, quantity, style)"""
        modifiers = {}
        
        # Size modifiers
        size_patterns = {
            'big': ['big', 'large', 'king', 'queen', 'full', 'huge'],
            'small': ['small', 'tiny', 'compact', 'mini', 'little'],
            'medium': ['medium', 'regular', 'standard', 'normal']
        }
        
        for size, keywords in size_patterns.items():
            if any(kw in text for kw in keywords):
                modifiers['size'] = size
                break
        
        # Quantity (already extracted in _extract_count, but store here too)
        quantity_match = re.search(r'\b(two|three|four|five|several|multiple|many|couple|pair)\b', text)
        if quantity_match:
            modifiers['quantity'] = quantity_match.group(1)
        
        # Style modifiers (already in aesthetic_preferences, but could add more)
        style_words = ['elegant', 'rustic', 'vintage', 'luxury', 'affordable']
        for style in style_words:
            if style in text:
                modifiers['style'] = style
                break
        
        return modifiers


def example_usage():
    """Example of how IntentParser works"""
    examples = [
        "I need a bed near the window",
        "I work from home, so I need a desk and chair",
        "Put the sofa in the corner, but not too close to the door",
        "I want seating for guests",
        "I need storage and a place to work"
    ]
    
    parser = IntentParser()
    for example in examples:
        intent = parser.parse(example)
        print(f"\nInput: {example}")
        print(f"Furniture: {intent.furniture}")
        print(f"Constraints: {intent.constraints}")
        print(f"Lifestyle: {intent.lifestyle_hints}")
        print(f"Needs clarification: {intent.needs_clarification}")


if __name__ == "__main__":
    example_usage()

