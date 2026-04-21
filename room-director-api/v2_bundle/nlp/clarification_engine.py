"""
Clarification Engine - Generates smart, context-aware questions when input is ambiguous.

Phase 5: Proactively asks relevant questions to resolve ambiguity before generation.
"""

import yaml
import os
from typing import Dict, List, Optional, Any
from pathlib import Path
from nlp.ambiguity_detector import AmbiguityDetector, AmbiguityIssue, AmbiguitySeverity
from nlp.intent_parser import ParsedIntent
from nlp.context_manager import ContextManager


class ClarificationEngine:
    """Generates contextually relevant clarification questions"""
    
    def __init__(self, question_templates_path: Optional[str] = None):
        """Initialize with question templates"""
        if question_templates_path is None:
            config_dir = Path(__file__).parent.parent / "configs"
            question_templates_path = config_dir / "question_templates.yaml"
        
        self.templates = self._load_templates(question_templates_path)
        self.ambiguity_detector = AmbiguityDetector()
        self.max_questions_per_turn = 3
    
    def _load_templates(self, path: Path) -> Dict[str, Any]:
        """Load question templates from YAML"""
        if not os.path.exists(path):
            print(f"⚠️  Question templates not found at {path}, using defaults")
            return self._get_default_templates()
        
        with open(path, 'r', encoding='utf-8') as f:
            data = yaml.safe_load(f)
        return data
    
    def _get_default_templates(self) -> Dict[str, Any]:
        """Fallback default templates"""
        return {
            'question_templates': {
                'furniture_type': {
                    'ambiguous_seating': {
                        'question': 'What type of seating would you like?',
                        'options': ['sofa', 'chairs', 'armchair']
                    }
                },
                'spatial_location': {
                    'corner': {
                        'question': 'Which corner would you like?',
                        'options': ['top-left', 'top-right', 'bottom-left', 'bottom-right']
                    }
                }
            }
        }
    
    def needs_clarification(
        self,
        intent: ParsedIntent,
        context: Optional[ContextManager] = None
    ) -> bool:
        """
        Check if clarification is needed before proceeding.
        
        Args:
            intent: ParsedIntent to check
            context: Optional context manager for context-aware checking
            
        Returns:
            True if clarification is needed
        """
        return self.ambiguity_detector.needs_clarification(intent)
    
    def generate_questions(
        self,
        intent: ParsedIntent,
        context: Optional[ContextManager] = None,
        room_config: Optional[Dict[str, Any]] = None
    ) -> List[Dict[str, Any]]:
        """
        Generate clarification questions for ambiguous intent.
        
        Args:
            intent: ParsedIntent with ambiguities
            context: Optional context for context-aware questions
            room_config: Optional room config for room-specific questions
            
        Returns:
            List of question dictionaries with question text, options, etc.
        """
        ambiguities = self.ambiguity_detector.detect_ambiguities(intent)
        
        # Filter to only critical and important (helpful can be skipped)
        critical_ambiguities = [
            a for a in ambiguities
            if a.severity in [AmbiguitySeverity.CRITICAL, AmbiguitySeverity.IMPORTANT]
        ]
        
        # Limit number of questions
        critical_ambiguities = critical_ambiguities[:self.max_questions_per_turn]
        
        questions = []
        for ambiguity in critical_ambiguities:
            question = self._generate_question_for_ambiguity(
                ambiguity, intent, context, room_config
            )
            if question:
                questions.append(question)
        
        return questions
    
    def _generate_question_for_ambiguity(
        self,
        ambiguity: AmbiguityIssue,
        intent: ParsedIntent,
        context: Optional[ContextManager],
        room_config: Optional[Dict[str, Any]]
    ) -> Optional[Dict[str, Any]]:
        """Generate a specific question for an ambiguity issue"""
        
        # Get template
        template_key = ambiguity.question_template_key
        if not template_key:
            # Generate generic question
            return {
                'question': f"Could you clarify: {ambiguity.description}?",
                'type': ambiguity.type.value,
                'severity': ambiguity.severity.value
            }
        
        # Parse template key (e.g., "furniture_type.ambiguous_seating")
        parts = template_key.split('.')
        if len(parts) != 2:
            return None
        
        category, specific = parts
        templates = self.templates.get('question_templates', {})
        category_templates = templates.get(category, {})
        template = category_templates.get(specific, {})
        
        if not template:
            return None
        
        # Build question with context
        question_text = template.get('question', '')
        options = template.get('options', [])
        
        # Customize question based on context
        if context:
            # Add context from previous conversation
            previous_furniture = context.get_furniture_by_type(ambiguity.affected_furniture) if ambiguity.affected_furniture else []
            if previous_furniture:
                question_text += f" (You mentioned {ambiguity.affected_furniture} before)"
        
        # Customize based on room config
        if room_config and 'window' in question_text.lower():
            windows = room_config.get('windows', [])
            if len(windows) > 1:
                question_text += f" (There are {len(windows)} windows in the room)"
        
        # Format options nicely
        formatted_options = self._format_options(options, ambiguity, room_config)
        
        return {
            'question': question_text,
            'options': formatted_options,
            'type': ambiguity.type.value,
            'severity': ambiguity.severity.value,
            'template_key': template_key,
            'context': template.get('context', ''),
            'affects': template.get('affects', '')
        }
    
    def _format_options(
        self,
        options: List[str],
        ambiguity: AmbiguityIssue,
        room_config: Optional[Dict[str, Any]]
    ) -> List[str]:
        """Format options with context-specific information"""
        formatted = []
        
        for option in options:
            # Add room-specific context
            if room_config and 'window' in option.lower():
                windows = room_config.get('windows', [])
                if windows:
                    # Could add window positions to options
                    pass
            
            # Add furniture-specific context
            if ambiguity.affected_furniture:
                option = option.replace('{furniture_type}', ambiguity.affected_furniture)
            
            formatted.append(option)
        
        return formatted
    
    def ask(
        self,
        user_input: str,
        intent: Optional[ParsedIntent] = None,
        context: Optional[ContextManager] = None,
        room_config: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Main entry point: Check if clarification needed and generate questions.
        
        Returns:
            Dict with:
            - needs_clarification: bool
            - questions: List of question dicts
            - partial_intent: ParsedIntent (if available)
        """
        from nlp.intent_parser import IntentParser
        
        if intent is None:
            parser = IntentParser()
            intent = parser.parse(user_input)
        
        if not self.needs_clarification(intent, context):
            return {
                'needs_clarification': False,
                'questions': []
            }
        
        questions = self.generate_questions(intent, context, room_config)
        
        return {
            'needs_clarification': True,
            'questions': questions,
            'partial_intent': intent
        }


def example_usage():
    """Example of how ClarificationEngine works"""
    from nlp.intent_parser import IntentParser
    from nlp.context_manager import ContextManager
    
    parser = IntentParser()
    engine = ClarificationEngine()
    context = ContextManager()
    
    test_cases = [
        "I want seating for guests",
        "Put something in the corner",
        "I need a desk near the window"
    ]
    
    for test in test_cases:
        intent = parser.parse(test)
        result = engine.ask(test, intent, context)
        
        print(f"\nInput: {test}")
        if result['needs_clarification']:
            print("❓ Needs clarification:")
            for q in result['questions']:
                print(f"  Q: {q['question']}")
                if q.get('options'):
                    print(f"    Options: {', '.join(q['options'])}")
        else:
            print("✅ No clarification needed")


if __name__ == "__main__":
    example_usage()





