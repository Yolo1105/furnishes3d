"""
Conversational Generator - Wrapper around SequentialWFCGenerator that handles
natural language input and maintains conversation context.

Phase 3: Now supports multi-turn conversations with context tracking,
reference resolution, and iterative refinement.
"""

import os
from typing import Dict, List, Optional, Any
from core.config_loader import ConfigLoader
from core.furniture import Furniture
from generation.sequential_wfc_generator import SequentialWFCGenerator
from nlp.intent_parser import IntentParser
from nlp.furniture_extractor import FurnitureExtractor
from nlp.constraint_extractor import ConstraintExtractor
from nlp.context_manager import ContextManager
from nlp.reference_resolver import ReferenceResolver
from nlp.refinement_handler import RefinementHandler
from nlp.clarification_engine import ClarificationEngine
from nlp.explanation_generator import ExplanationGenerator
from nlp.reasoning_tracker import ReasoningTracker
from nlp.feasibility_explainer import FeasibilityExplainer
from nlp.error_handler import ErrorHandler, NLPError, ErrorType
import yaml
import json


class ConversationalGenerator:
    """
    High-level interface that accepts natural language and generates layouts.
    
    Phase 3 Features:
    - Multi-turn conversation support
    - Context tracking and reference resolution
    - Iterative refinement ("move this", "try again")
    - Layout version history
    """
    
    def __init__(self, room_config_path: Optional[str] = None):
        """Initialize with room configuration"""
        self.room_config = ConfigLoader.get_room_config(room_config_path)
        
        # Phase 3: Context management
        self.context = ContextManager()
        self.refinement_handler = RefinementHandler(self.context, self.room_config)
        
        # Phase 5: Clarification engine
        self.clarification_engine = ClarificationEngine()
        
        # Phase 7: Explanation and reasoning
        self.reasoning_tracker = ReasoningTracker()
        self.explanation_generator = ExplanationGenerator(self.reasoning_tracker)
        self.feasibility_explainer = FeasibilityExplainer(self.room_config)
        
        # Phase 8: Error handling
        self.error_handler = ErrorHandler()
        
        # Initialize NLP components
        self.intent_parser = IntentParser()
        self.furniture_extractor = FurnitureExtractor()
        self.constraint_extractor = ConstraintExtractor()  # Now an instance
        
        # Generator will be created when needed
        self.generator = None
        
        # Specialized modules (lazy initialization)
        self._rearrangement_generator = None
        self._what_if_analyzer = None
        self._progressive_interface = None
    
    def process_input(self, user_input: str, visualize: bool = False) -> Dict[str, Any]:
        """
        Process natural language input and generate/refine layout.
        
        Phase 3: Now handles refinements, references, and context-aware generation.
        Now routes to specialized modules when appropriate.
        
        Args:
            user_input: Natural language description
            visualize: Whether to generate visualization
            
        Returns:
            Dictionary with layout, explanation, and any clarification needs
        """
        # Check for specialized intent routing
        specialized_intent = self.detect_specialized_intent(user_input)
        if specialized_intent == 'rearrangement':
            return self.route_to_rearrangement(user_input)
        elif specialized_intent == 'what_if':
            return self.route_to_what_if(user_input)
        elif specialized_intent == 'progressive':
            return self.route_to_progressive()
        
        # Phase 3: Check if this is a refinement request
        current_layout = self.context.get_current_layout()
        if current_layout:
            refinement_result = self.refinement_handler.handle_refinement(
                user_input, current_layout
            )
            
            # If it's a refinement that doesn't need regeneration
            if not refinement_result.get('needs_regeneration', True):
                if refinement_result.get('updated_layout'):
                    # Update context with refined layout
                    self.context.add_turn(
                        user_input=user_input,
                        intent=None,  # Refinement doesn't have parsed intent
                        furniture_plan=self.context.current_furniture_plan,
                        layout_before=current_layout,
                        layout_after=refinement_result['updated_layout'],
                        action_taken=refinement_result['action'],
                        result=refinement_result
                    )
                    
                    return {
                        'status': 'refined',
                        'layout': refinement_result['updated_layout'],
                        'action': refinement_result['action'],
                        'message': refinement_result.get('message', 'Layout refined'),
                        'success': True
                    }
                elif refinement_result.get('action') == 'clarify':
                    return {
                        'status': 'needs_clarification',
                        'clarification_questions': refinement_result['clarification_questions']
                    }
        
        # Original generation flow (for new layouts or regenerations)
        # Phase 8: Parse intent with error handling
        try:
            intent = self.error_handler.safe_execute(
                self.intent_parser.parse,
                user_input,
                error_type=ErrorType.PARSING_ERROR,
                default_return=None
            )
            if intent is None:
                return {
                    'status': 'error',
                    'error': 'Failed to parse input',
                    'message': 'I had trouble understanding your request. Could you rephrase?'
                }
        except NLPError as e:
            return {
                'status': 'error',
                'error': e.error_type.value,
                'message': e.to_user_message()
            }
        
        # Phase 5: Enhanced clarification check
        clarification_result = self.clarification_engine.ask(
            user_input, intent, self.context, self.room_config
        )
        
        if clarification_result['needs_clarification']:
            # Format questions nicely
            questions = []
            for q in clarification_result['questions']:
                question_text = q['question']
                if q.get('options'):
                    question_text += f"\n   Options: {', '.join(q['options'])}"
                questions.append(question_text)
            
            return {
                'status': 'needs_clarification',
                'clarification_questions': questions,
                'question_details': clarification_result['questions'],
                'partial_intent': clarification_result.get('partial_intent')
            }
        
        # Phase 8: Expand furniture with error handling
        try:
            intent = self.error_handler.safe_execute(
                self.furniture_extractor.expand_furniture,
                intent,
                error_type=ErrorType.EXTRACTION_ERROR,
                default_return=intent  # Fallback to original intent
            )
        except NLPError as e:
            return {
                'status': 'error',
                'error': e.error_type.value,
                'message': e.to_user_message()
            }
        
        # Phase 3: Handle preserved furniture
        preserved = self.context.get_preserved_furniture()
        if preserved:
            # Add preserved furniture to plan
            for furn in preserved:
                # Check if already in plan
                existing_types = [f['type'] for f in intent.furniture]
                if furn.type not in existing_types:
                    intent.furniture.append({
                        'type': furn.type,
                        'count': 1,
                        'confidence': 'preserved',
                        'source': 'context_preserved',
                        'preserved_id': furn.id
                    })
        
        # Phase 8: Extract constraints with error handling
        try:
            furniture_plan = self.error_handler.safe_execute(
                self.constraint_extractor.to_furniture_plan_format,
                intent,
                self.room_config,
                error_type=ErrorType.CONSTRAINT_ERROR,
                default_return=None
            )
            if furniture_plan is None:
                return {
                    'status': 'error',
                    'error': 'constraint_error',
                    'message': 'I couldn\'t apply those constraints. Try simpler ones like "near window" or "against wall".'
                }
        except NLPError as e:
            return {
                'status': 'error',
                'error': e.error_type.value,
                'message': e.to_user_message()
            }
        
        # Get layout before generation
        layout_before = self.context.get_current_layout()
        
        # Generate layout
        generation_plan = furniture_plan['furniture_list']
        
        self.generator = SequentialWFCGenerator(
            room_config=self.room_config,
            generation_plan=generation_plan,
            max_attempts_per_furniture=10,
            max_backtrack_attempts=3,
            backtrack_window=2
        )
        
        # Phase 8: Generate layout with error handling
        output_dir = "output/conversational" if visualize else None
        try:
            layout = self.error_handler.safe_execute(
                self.generator.generate,
                furniture_plan=generation_plan,
                visualize_steps=visualize,
                output_dir=output_dir,
                error_type=ErrorType.GENERATION_ERROR,
                default_return=[]
            )
        except NLPError as e:
            return {
                'status': 'error',
                'error': e.error_type.value,
                'message': e.to_user_message(),
                'partial_layout': self.generator.placed_furniture if hasattr(self.generator, 'placed_furniture') else []
            }
        
        # Phase 3: Update context
        self.context.add_turn(
            user_input=user_input,
            intent=intent,
            furniture_plan=furniture_plan,
            layout_before=layout_before,
            layout_after=layout,
            action_taken='generate',
            result={'success': self.generator.success}
        )
        
        # Save layout version
        self.context.save_layout_version(layout, furniture_plan)
        
        # Phase 7: Generate enhanced explanation
        explanation = self.explanation_generator.explain_layout(
            layout, intent, self.room_config, self.context
        )
        
        return {
            'status': 'success' if self.generator.success else 'partial',
            'layout': layout,
            'explanation': explanation,
            'furniture_plan': furniture_plan,
            'success': self.generator.success,
            'turn_number': self.context.turn_counter
        }
    
    def refine_layout(self, refinement_input: str) -> Dict[str, Any]:
        """
        Refine existing layout based on user feedback.
        
        Phase 3: Now fully implemented with context-aware refinement.
        
        Examples:
        - "Move the desk to the other wall"
        - "I don't like that, try something else"
        - "Keep the bed but change everything else"
        """
        # Use the main process_input which now handles refinements
        return self.process_input(refinement_input)
    
    def get_previous_version(self, steps_back: int = 1) -> Optional[Dict[str, Any]]:
        """Get a previous layout version"""
        version = self.context.get_previous_version(steps_back)
        if version:
            return {
                'layout': version.layout,
                'furniture_plan': version.furniture_plan,
                'version_id': version.version_id,
                'timestamp': version.timestamp
            }
        return None
    
    def go_back(self, steps_back: int = 1) -> Dict[str, Any]:
        """Go back to a previous layout version"""
        version = self.context.get_previous_version(steps_back)
        if version:
            self.context.current_layout = version.layout
            self.context.current_furniture_plan = version.furniture_plan
            return {
                'status': 'restored',
                'layout': version.layout,
                'version_id': version.version_id,
                'message': f'Restored to version {version.version_id}'
            }
        return {
            'status': 'error',
            'message': f'No previous version found {steps_back} steps back'
        }
    
    def explain_why_not_feasible(
        self,
        furniture_type: str,
        constraint: str,
        current_layout: Optional[List[Furniture]] = None
    ) -> str:
        """
        Explain why a request is not feasible (Phase 7).
        
        Args:
            furniture_type: Type of furniture that couldn't be placed
            constraint: What constraint failed
            current_layout: Current layout (for context)
            
        Returns:
            Human-readable explanation with suggestions
        """
        layout = current_layout or self.context.get_current_layout() or []
        return self.feasibility_explainer.explain_constraint_conflict(
            furniture_type, [constraint]
        )
    
    def get_conversation_summary(self) -> Dict[str, Any]:
        """Get summary of conversation so far"""
        return self.context.get_conversation_summary()


def example_usage():
    """Example of using ConversationalGenerator"""
    generator = ConversationalGenerator()
    
    examples = [
        "I need a bed near the window",
        "I work from home, so I need a desk and chair",
        "I want a cozy reading corner with a chair and bookshelf"
    ]
    
    for example in examples:
        print(f"\n{'='*60}")
        print(f"User: {example}")
        result = generator.process_input(example, visualize=False)
        
        if result['status'] == 'needs_clarification':
            print(f"System: I need to clarify: {result['clarification_questions']}")
        else:
            print(f"System: Generated layout with {len(result['layout'])} furniture items")
            if result['explanation']:
                for f_type, explanation in result['explanation'].items():
                    print(f"  - {f_type}: {explanation}")


if __name__ == "__main__":
    example_usage()

