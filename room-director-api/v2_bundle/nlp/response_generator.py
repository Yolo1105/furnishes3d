"""
Response Generator - Generates natural language responses to users.

Phase 9: Template-based response generation with context-aware explanations.
"""

from typing import Dict, List, Optional, Any
import random
from nlp.intent_parser import IntentType, Sentiment


class ResponseGenerator:
    """Generates natural language responses"""
    
    # Response templates
    TEMPLATES = {
        'acknowledgment': [
            "Got it — I've {action}.",
            "I've {action}.",
            "Done — {action}.",
            "Okay, {action}.",
        ],
        'acknowledgment_with_details': [
            "Got it — I've {action}. {details}",
            "I've {action}. {details}",
            "Done — {action}. {details}",
        ],
        'clarification_request': [
            "Just to make sure I get this right: {question}",
            "Quick question: {question}",
            "I need to clarify: {question}",
            "To help me place things correctly: {question}",
        ],
        'confirmation_summary': [
            "Here's what I have so far: {summary}. Want me to generate a layout?",
            "So far we have: {summary}. Ready to generate?",
            "Current plan: {summary}. Should I proceed?",
        ],
        'explanation': [
            "I {action} because {reason}.",
            "{action} — {reason}.",
            "I chose to {action} since {reason}.",
        ],
        'offering_alternatives': [
            "I can also try: {alternatives}. Which sounds better?",
            "Here are some options: {alternatives}. What do you prefer?",
            "Alternative options: {alternatives}. Which one?",
        ],
        'handling_impossible': [
            "{issue}. Want me to try it anyway, or should we {suggestion}?",
            "{issue}. I can {suggestion}, or we could try something else.",
            "That might be difficult: {issue}. How about {suggestion}?",
        ],
        'progress_update': [
            "So far we have: {summary}. Anything else before I generate the layout?",
            "Current items: {summary}. Need anything else?",
            "We've got: {summary}. Ready to generate?",
        ],
        'error': [
            "I had trouble with that: {error}. Could you rephrase?",
            "I'm not sure I understood: {error}. Can you clarify?",
            "Something went wrong: {error}. Please try again.",
        ],
    }
    
    @classmethod
    def generate_acknowledgment(
        cls,
        action: str,
        details: Optional[str] = None
    ) -> str:
        """Generate acknowledgment response"""
        if details:
            template = random.choice(cls.TEMPLATES['acknowledgment_with_details'])
            return template.format(action=action, details=details)
        else:
            template = random.choice(cls.TEMPLATES['acknowledgment'])
            return template.format(action=action)
    
    @classmethod
    def generate_clarification(
        cls,
        question: str
    ) -> str:
        """Generate clarification request"""
        template = random.choice(cls.TEMPLATES['clarification_request'])
        return template.format(question=question)
    
    @classmethod
    def generate_confirmation(
        cls,
        summary: str
    ) -> str:
        """Generate confirmation with summary"""
        template = random.choice(cls.TEMPLATES['confirmation_summary'])
        return template.format(summary=summary)
    
    @classmethod
    def generate_explanation(
        cls,
        action: str,
        reason: str
    ) -> str:
        """Generate explanation of placement"""
        template = random.choice(cls.TEMPLATES['explanation'])
        return template.format(action=action, reason=reason)
    
    @classmethod
    def generate_alternatives(
        cls,
        alternatives: List[str]
    ) -> str:
        """Generate alternative options"""
        # Format alternatives as "A) option1, B) option2, C) option3"
        formatted = []
        for i, alt in enumerate(alternatives, 1):
            formatted.append(f"{chr(64+i)}) {alt}")
        alt_text = ", ".join(formatted)
        
        template = random.choice(cls.TEMPLATES['offering_alternatives'])
        return template.format(alternatives=alt_text)
    
    @classmethod
    def generate_impossible_request(
        cls,
        issue: str,
        suggestion: str
    ) -> str:
        """Generate response for impossible requests"""
        template = random.choice(cls.TEMPLATES['handling_impossible'])
        return template.format(issue=issue, suggestion=suggestion)
    
    @classmethod
    def generate_progress_update(
        cls,
        summary: str
    ) -> str:
        """Generate progress update"""
        template = random.choice(cls.TEMPLATES['progress_update'])
        return template.format(summary=summary)
    
    @classmethod
    def generate_error(
        cls,
        error: str
    ) -> str:
        """Generate error response"""
        template = random.choice(cls.TEMPLATES['error'])
        return template.format(error=error)
    
    @classmethod
    def generate_layout_summary(
        cls,
        layout: List[Any],
        explanations: Optional[Dict[str, str]] = None
    ) -> str:
        """Generate summary of generated layout"""
        furniture_types = [f.type for f in layout]
        summary_parts = []
        
        # Count furniture
        from collections import Counter
        counts = Counter(furniture_types)
        items = []
        for f_type, count in counts.items():
            if count == 1:
                items.append(f_type)
            else:
                items.append(f"{count} {f_type}s")
        
        summary = ", ".join(items)
        
        if explanations:
            explanation_parts = []
            for f_type, explanation in explanations.items():
                explanation_parts.append(f"{f_type}: {explanation}")
            return f"Generated layout with {len(layout)} items ({summary}).\nExplanations:\n" + "\n".join(f"  • {e}" for e in explanation_parts)
        
        return f"Generated layout with {len(layout)} items: {summary}."
    
    @classmethod
    def generate_intent_response(
        cls,
        intent: IntentType,
        context: Optional[Dict[str, Any]] = None
    ) -> str:
        """Generate response based on intent type"""
        context = context or {}
        
        if intent == IntentType.PLACE:
            furniture = context.get('furniture', [])
            if furniture:
                items = [f.get('type', 'item') for f in furniture]
                return cls.generate_acknowledgment(
                    f"added {', '.join(items)}",
                    "Ready to generate the layout?"
                )
            return "What furniture would you like to add?"
        
        elif intent == IntentType.MOVE:
            return cls.generate_acknowledgment("moved the furniture as requested")
        
        elif intent == IntentType.REMOVE:
            return cls.generate_acknowledgment("removed the furniture")
        
        elif intent == IntentType.QUERY_FEASIBILITY:
            return "Let me check if that's feasible..."
        
        elif intent == IntentType.QUERY_OPTIONS:
            return "Here are some options..."
        
        elif intent == IntentType.GIVE_FEEDBACK_POSITIVE:
            return "Great! I'll keep that in mind."
        
        elif intent == IntentType.GIVE_FEEDBACK_NEGATIVE:
            return "I understand. Let me try something different."
        
        elif intent == IntentType.REQUEST_EXPLANATION:
            return "Let me explain why I made those choices..."
        
        elif intent == IntentType.UNDO:
            return "Reverted to the previous version."
        
        elif intent == IntentType.START_OVER:
            return "Starting fresh with a new layout."
        
        return "I understand. Let me help with that."


def example_usage():
    """Example of response generation"""
    generator = ResponseGenerator()
    
    print("Acknowledgment:", generator.generate_acknowledgment("added a desk and chair"))
    print("\nClarification:", generator.generate_clarification("What type of seating?"))
    print("\nExplanation:", generator.generate_explanation(
        "placed the desk near the window",
        "you mentioned working from home"
    ))
    print("\nAlternatives:", generator.generate_alternatives([
        "desk on left wall",
        "desk centered",
        "desk in corner"
    ]))


if __name__ == "__main__":
    example_usage()





