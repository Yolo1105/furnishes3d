"""
Error Handler - Comprehensive error handling for NLP pipeline.

Phase 8: Provides graceful error handling, recovery, and user-friendly
error messages throughout the NLP processing pipeline.
"""

from typing import Optional, Dict, Any, List
import traceback
from enum import Enum


class ErrorType(Enum):
    """Types of errors that can occur in NLP pipeline"""
    PARSING_ERROR = "parsing_error"
    EXTRACTION_ERROR = "extraction_error"
    CONSTRAINT_ERROR = "constraint_error"
    GENERATION_ERROR = "generation_error"
    REFINEMENT_ERROR = "refinement_error"
    CONTEXT_ERROR = "context_error"
    SPATIAL_ERROR = "spatial_error"
    CLARIFICATION_ERROR = "clarification_error"
    UNKNOWN_ERROR = "unknown_error"


class NLPError(Exception):
    """Base exception for NLP pipeline errors"""
    def __init__(self, message: str, error_type: ErrorType, details: Optional[Dict[str, Any]] = None):
        super().__init__(message)
        self.error_type = error_type
        self.details = details or {}
        self.message = message
    
    def to_user_message(self) -> str:
        """Convert error to user-friendly message"""
        base_messages = {
            ErrorType.PARSING_ERROR: "I had trouble understanding your request.",
            ErrorType.EXTRACTION_ERROR: "I couldn't identify the furniture you mentioned.",
            ErrorType.CONSTRAINT_ERROR: "I couldn't apply those constraints.",
            ErrorType.GENERATION_ERROR: "I couldn't generate a layout with those requirements.",
            ErrorType.REFINEMENT_ERROR: "I couldn't make that change to the layout.",
            ErrorType.CONTEXT_ERROR: "I lost track of our conversation.",
            ErrorType.SPATIAL_ERROR: "I couldn't understand that location.",
            ErrorType.CLARIFICATION_ERROR: "I need more information to proceed.",
            ErrorType.UNKNOWN_ERROR: "Something went wrong. Please try again."
        }
        
        base = base_messages.get(self.error_type, "Something went wrong.")
        
        if self.details.get('suggestion'):
            return f"{base} {self.details['suggestion']}"
        
        return base


class ErrorHandler:
    """Handles errors gracefully throughout NLP pipeline"""
    
    @staticmethod
    def handle_parsing_error(error: Exception, user_input: str) -> NLPError:
        """Handle errors during intent parsing"""
        return NLPError(
            message=f"Failed to parse user input: {str(error)}",
            error_type=ErrorType.PARSING_ERROR,
            details={
                'user_input': user_input,
                'suggestion': "Could you rephrase your request? For example: 'I need a bed and desk'"
            }
        )
    
    @staticmethod
    def handle_extraction_error(error: Exception, furniture_type: str) -> NLPError:
        """Handle errors during furniture extraction"""
        return NLPError(
            message=f"Failed to extract furniture: {str(error)}",
            error_type=ErrorType.EXTRACTION_ERROR,
            details={
                'furniture_type': furniture_type,
                'suggestion': f"I don't recognize '{furniture_type}'. Try: bed, desk, sofa, chair, table, wardrobe, bookshelf"
            }
        )
    
    @staticmethod
    def handle_constraint_error(error: Exception, constraint: str) -> NLPError:
        """Handle errors during constraint application"""
        return NLPError(
            message=f"Failed to apply constraint: {str(error)}",
            error_type=ErrorType.CONSTRAINT_ERROR,
            details={
                'constraint': constraint,
                'suggestion': f"I couldn't apply '{constraint}'. Try simpler constraints like 'near window' or 'against wall'"
            }
        )
    
    @staticmethod
    def handle_generation_error(error: Exception, furniture_plan: Dict[str, Any]) -> NLPError:
        """Handle errors during layout generation"""
        furniture_count = len(furniture_plan.get('furniture_list', []))
        return NLPError(
            message=f"Failed to generate layout: {str(error)}",
            error_type=ErrorType.GENERATION_ERROR,
            details={
                'furniture_count': furniture_count,
                'suggestion': f"I couldn't place {furniture_count} items. Try fewer items or simpler constraints."
            }
        )
    
    @staticmethod
    def handle_refinement_error(error: Exception, refinement_type: str) -> NLPError:
        """Handle errors during layout refinement"""
        return NLPError(
            message=f"Failed to refine layout: {str(error)}",
            error_type=ErrorType.REFINEMENT_ERROR,
            details={
                'refinement_type': refinement_type,
                'suggestion': "I couldn't make that change. Try: 'move the desk left' or 'remove the bed'"
            }
        )
    
    @staticmethod
    def handle_spatial_error(error: Exception, spatial_term: str) -> NLPError:
        """Handle errors during spatial resolution"""
        return NLPError(
            message=f"Failed to resolve spatial term: {str(error)}",
            error_type=ErrorType.SPATIAL_ERROR,
            details={
                'spatial_term': spatial_term,
                'suggestion': f"I couldn't understand '{spatial_term}'. Try: 'near window', 'in corner', 'against wall'"
            }
        )
    
    @staticmethod
    def wrap_function(func, error_type: ErrorType, default_return=None):
        """Decorator to wrap functions with error handling"""
        def wrapper(*args, **kwargs):
            try:
                return func(*args, **kwargs)
            except Exception as e:
                error = NLPError(
                    message=f"Error in {func.__name__}: {str(e)}",
                    error_type=error_type,
                    details={'function': func.__name__, 'traceback': traceback.format_exc()}
                )
                if default_return is not None:
                    return default_return
                raise error
        return wrapper
    
    @staticmethod
    def safe_execute(func, *args, error_type: ErrorType = ErrorType.UNKNOWN_ERROR, default_return=None, **kwargs):
        """Safely execute a function with error handling"""
        try:
            return func(*args, **kwargs)
        except NLPError:
            raise  # Re-raise NLP errors as-is
        except Exception as e:
            error = NLPError(
                message=f"Error in {func.__name__}: {str(e)}",
                error_type=error_type,
                details={'function': func.__name__, 'args': str(args), 'kwargs': str(kwargs)}
            )
            if default_return is not None:
                return default_return
            raise error


def example_usage():
    """Example of error handling"""
    from nlp.intent_parser import IntentParser
    
    parser = IntentParser()
    handler = ErrorHandler()
    
    # Safe parsing
    try:
        intent = handler.safe_execute(
            parser.parse,
            "I need a bed",
            error_type=ErrorType.PARSING_ERROR,
            default_return=None
        )
        if intent:
            print(f"Parsed: {intent.furniture}")
    except NLPError as e:
        print(f"Error: {e.to_user_message()}")


if __name__ == "__main__":
    example_usage()





