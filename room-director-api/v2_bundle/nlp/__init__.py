"""
Natural Language Processing module for furniture arrangement system.

This module bridges the gap between natural user input and structured
furniture placement requirements.
"""

from nlp.intent_parser import IntentParser
from nlp.furniture_extractor import FurnitureExtractor
from nlp.constraint_extractor import ConstraintExtractor

__all__ = [
    'IntentParser',
    'FurnitureExtractor', 
    'ConstraintExtractor',
]





