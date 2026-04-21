"""
Context Manager - Tracks conversation history, layout state, and user preferences.

Enables multi-turn conversations where the system remembers:
- Previous layout states
- User preferences and constraints
- Furniture references ("the desk", "that bed")
- Conversation history
"""

from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
import copy
from core.furniture import Furniture


@dataclass
class ConversationTurn:
    """Represents a single turn in the conversation"""
    turn_number: int
    timestamp: datetime
    user_input: str
    intent: Any  # ParsedIntent
    furniture_plan: Dict[str, Any]
    layout_before: Optional[List[Furniture]] = None
    layout_after: Optional[List[Furniture]] = None
    action_taken: str = ""  # "generate", "refine", "clarify", etc.
    result: Dict[str, Any] = field(default_factory=dict)


@dataclass
class LayoutVersion:
    """Represents a version of the layout"""
    version_id: int
    timestamp: datetime
    layout: List[Furniture]
    furniture_plan: Dict[str, Any]
    score: Optional[float] = None
    user_feedback: Optional[str] = None  # "liked", "disliked", "needs_change"


class ContextManager:
    """Manages conversation context and layout state"""
    
    def __init__(self):
        """Initialize empty context"""
        self.conversation_history: List[ConversationTurn] = []
        self.layout_versions: List[LayoutVersion] = []
        self.current_layout: Optional[List[Furniture]] = None
        self.current_furniture_plan: Optional[Dict[str, Any]] = None
        self.user_preferences: Dict[str, Any] = {}
        self.preserved_furniture: List[str] = []  # Furniture IDs to preserve during refinement
        self.turn_counter = 0
        self.version_counter = 0
    
    def add_turn(
        self,
        user_input: str,
        intent: Any,
        furniture_plan: Dict[str, Any],
        layout_before: Optional[List[Furniture]] = None,
        layout_after: Optional[List[Furniture]] = None,
        action_taken: str = "generate",
        result: Optional[Dict[str, Any]] = None
    ) -> ConversationTurn:
        """Add a new conversation turn"""
        self.turn_counter += 1
        
        turn = ConversationTurn(
            turn_number=self.turn_counter,
            timestamp=datetime.now(),
            user_input=user_input,
            intent=intent,
            furniture_plan=furniture_plan,
            layout_before=copy.deepcopy(layout_before) if layout_before else None,
            layout_after=copy.deepcopy(layout_after) if layout_after else None,
            action_taken=action_taken,
            result=result or {}
        )
        
        self.conversation_history.append(turn)
        
        # Update current layout if provided
        if layout_after:
            self.current_layout = copy.deepcopy(layout_after)
            self.current_furniture_plan = furniture_plan
        
        return turn
    
    def save_layout_version(
        self,
        layout: List[Furniture],
        furniture_plan: Optional[Dict[str, Any]] = None,
        score: Optional[float] = None,
        user_feedback: Optional[str] = None
    ) -> LayoutVersion:
        """Save a version of the layout for history/rollback"""
        self.version_counter += 1
        
        version = LayoutVersion(
            version_id=self.version_counter,
            timestamp=datetime.now(),
            layout=copy.deepcopy(layout),
            furniture_plan=furniture_plan or self.current_furniture_plan,
            score=score,
            user_feedback=user_feedback
        )
        
        self.layout_versions.append(version)
        return version
    
    def get_previous_version(self, steps_back: int = 1) -> Optional[LayoutVersion]:
        """Get a previous layout version"""
        if len(self.layout_versions) < steps_back:
            return None
        return self.layout_versions[-(steps_back + 1)]
    
    def get_current_layout(self) -> Optional[List[Furniture]]:
        """Get current layout"""
        return copy.deepcopy(self.current_layout) if self.current_layout else None
    
    def update_preferences(self, preferences: Dict[str, Any]):
        """Update user preferences"""
        self.user_preferences.update(preferences)
    
    def get_preferences(self) -> Dict[str, Any]:
        """Get current user preferences"""
        return copy.deepcopy(self.user_preferences)
    
    def preserve_furniture(self, furniture_ids: List[str]):
        """Mark furniture to preserve during refinement"""
        self.preserved_furniture = furniture_ids.copy()
    
    def clear_preserved_furniture(self):
        """Clear preserved furniture list"""
        self.preserved_furniture = []
    
    def get_preserved_furniture(self) -> List[Furniture]:
        """Get furniture that should be preserved"""
        if not self.current_layout or not self.preserved_furniture:
            return []
        
        return [
            f for f in self.current_layout
            if f.id in self.preserved_furniture
        ]
    
    def find_furniture_by_reference(
        self,
        reference: str,
        furniture_type: Optional[str] = None
    ) -> Optional[Furniture]:
        """
        Find furniture by reference string.
        
        Examples:
        - "the desk" → find desk
        - "that bed" → find bed
        - "it" → find most recently mentioned furniture
        """
        if not self.current_layout:
            return None
        
        reference = reference.lower().strip()
        
        # Handle pronouns
        if reference in ['it', 'that', 'this', 'the one']:
            # Find most recently mentioned furniture
            if furniture_type:
                matching = [f for f in self.current_layout if f.type == furniture_type]
                return matching[-1] if matching else None
            # Return most recently placed
            return self.current_layout[-1] if self.current_layout else None
        
        # Handle "the [type]"
        if reference.startswith('the '):
            f_type = reference[4:].strip()
            matching = [f for f in self.current_layout if f.type == f_type]
            return matching[-1] if matching else None
        
        # Handle direct type reference
        matching = [f for f in self.current_layout if f.type == reference]
        return matching[-1] if matching else None
    
    def get_conversation_summary(self) -> Dict[str, Any]:
        """Get summary of conversation so far"""
        return {
            'total_turns': len(self.conversation_history),
            'layout_versions': len(self.layout_versions),
            'has_current_layout': self.current_layout is not None,
            'furniture_count': len(self.current_layout) if self.current_layout else 0,
            'preferences': self.get_preferences(),
            'recent_actions': [
                turn.action_taken for turn in self.conversation_history[-5:]
            ]
        }
    
    def get_furniture_by_type(self, furniture_type: str) -> List[Furniture]:
        """Get all furniture of a specific type"""
        if not self.current_layout:
            return []
        return [f for f in self.current_layout if f.type == furniture_type]
    
    def get_last_mentioned_furniture(self) -> Optional[Furniture]:
        """Get the most recently mentioned/placed furniture"""
        if not self.current_layout:
            return None
        return self.current_layout[-1]
    
    def clear_context(self):
        """Clear all context (start fresh)"""
        self.conversation_history = []
        self.layout_versions = []
        self.current_layout = None
        self.current_furniture_plan = None
        self.user_preferences = {}
        self.preserved_furniture = []
        self.turn_counter = 0
        self.version_counter = 0


def example_usage():
    """Example of how ContextManager works"""
    from nlp.intent_parser import IntentParser
    
    context = ContextManager()
    parser = IntentParser()
    
    # Turn 1: Initial request
    user_input1 = "I need a bed and desk"
    intent1 = parser.parse(user_input1)
    # ... generate layout ...
    # context.add_turn(user_input1, intent1, furniture_plan, layout_after=layout)
    
    # Turn 2: Reference to previous
    user_input2 = "Move the desk to the other wall"
    # context.find_furniture_by_reference("the desk")  # Finds desk from turn 1
    
    print("Context manager ready for multi-turn conversations")


if __name__ == "__main__":
    example_usage()





