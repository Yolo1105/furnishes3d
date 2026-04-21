"""
Intent Classifier - Dedicated module for intent classification.

Phase 9: Extracted from intent_parser.py for better separation of concerns.
Provides comprehensive intent taxonomy and multi-intent handling.
"""

import re
from typing import List, Optional
from nlp.intent_parser import IntentType


class IntentClassifier:
    """Classifies user intent from natural language"""
    
    # Intent keyword patterns
    INTENT_PATTERNS = {
        IntentType.PLACE: [
            r'\b(?:need|want|add|put|place|install|set up)\b',
            r'\b(?:desk|bed|sofa|chair|table)\b',  # Furniture mention implies placement
        ],
        IntentType.MOVE: [
            r'\b(?:move|shift|relocate|adjust|reposition|slide)\b',
            r'\b(?:to the (?:left|right|center|corner))\b',
        ],
        IntentType.REMOVE: [
            r'\b(?:remove|delete|get rid of|take away|eliminate)\b',
            r'\b(?:don\'?t want|no (?:bed|desk|sofa))\b',
        ],
        IntentType.REPLACE: [
            r'\b(?:swap|replace|instead of|use a|change to)\b',
            r'\b(?:bigger|smaller|different)\b',
        ],
        IntentType.QUERY_FEASIBILITY: [
            r'\b(?:would|can|could|is it possible|will it fit)\b',
            r'\b(?:feasible|fit|work|suitable)\b',
        ],
        IntentType.QUERY_OPTIONS: [
            r'\b(?:options|alternatives|what if|show me|suggestions)\b',
            r'\b(?:different (?:ways|options|arrangements))\b',
        ],
        IntentType.DESCRIBE_LIFESTYLE: [
            r'\b(?:work from home|yoga|entertain|reading|gaming|pet|child)\b',
            r'\b(?:lifestyle|habits|activities)\b',
        ],
        IntentType.DESCRIBE_AESTHETIC: [
            r'\b(?:cozy|minimalist|modern|style|aesthetic|design)\b',
            r'\b(?:look|feel|atmosphere)\b',
        ],
        IntentType.GIVE_FEEDBACK_POSITIVE: [
            r'\b(?:like|love|perfect|good|great|nice|excellent|wonderful)\b',
            r'\b(?:keep|stay|that works)\b',
        ],
        IntentType.GIVE_FEEDBACK_NEGATIVE: [
            r'\b(?:don\'?t like|hate|wrong|bad|terrible|awful|horrible)\b',
            r'\b(?:too cramped|feels wrong|not right)\b',
        ],
        IntentType.REQUEST_EXPLANATION: [
            r'\b(?:why|explain|reason|because|how come)\b',
            r'\b(?:tell me why|what\'?s the reason)\b',
        ],
        IntentType.UNDO: [
            r'\b(?:undo|go back|previous|revert|cancel)\b',
            r'\b(?:before|earlier version)\b',
        ],
        IntentType.START_OVER: [
            r'\b(?:start over|reset|new layout|fresh|begin again)\b',
            r'\b(?:clear|remove all|start from scratch)\b',
        ],
    }
    
    @classmethod
    def classify(cls, text: str) -> List[IntentType]:
        """
        Classify user intent, potentially returning multiple intents.
        
        Args:
            text: User input text
            
        Returns:
            List of IntentType enums (can be multiple for compound requests)
        """
        text_lower = text.lower()
        detected_intents = []
        
        # Check each intent type
        for intent_type, patterns in cls.INTENT_PATTERNS.items():
            for pattern in patterns:
                if re.search(pattern, text_lower, re.IGNORECASE):
                    if intent_type not in detected_intents:
                        detected_intents.append(intent_type)
                    break  # Found this intent, move to next
        
        # If no intent detected, default to PLACE if furniture is mentioned
        if not detected_intents:
            furniture_keywords = ['desk', 'bed', 'sofa', 'chair', 'table', 'wardrobe', 'bookshelf']
            if any(kw in text_lower for kw in furniture_keywords):
                detected_intents.append(IntentType.PLACE)
            else:
                detected_intents.append(IntentType.UNKNOWN)
        
        return detected_intents
    
    @classmethod
    def get_primary_intent(cls, text: str) -> IntentType:
        """Get the primary intent (first detected)"""
        intents = cls.classify(text)
        return intents[0] if intents else IntentType.UNKNOWN
    
    @classmethod
    def has_intent(cls, text: str, intent_type: IntentType) -> bool:
        """Check if text contains a specific intent"""
        return intent_type in cls.classify(text)


def example_usage():
    """Example of intent classification"""
    classifier = IntentClassifier()
    
    examples = [
        "I need a bed and desk",
        "Move the desk to the left",
        "I don't like this layout",
        "Can a king bed fit?",
        "I work from home",
        "Make it cozy",
        "Why is the desk there?",
        "Go back to the previous version",
        "Start over with a new layout"
    ]
    
    for example in examples:
        intents = classifier.classify(example)
        print(f"\n'{example}'")
        print(f"  Intents: {[i.value for i in intents]}")
        print(f"  Primary: {classifier.get_primary_intent(example).value}")


if __name__ == "__main__":
    example_usage()





