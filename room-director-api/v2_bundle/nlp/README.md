# Natural Language Processing Module

This module bridges the gap between natural user input and structured furniture placement requirements.

## Quick Start

```python
from nlp.intent_parser import IntentParser
from nlp.constraint_extractor import ConstraintExtractor

# Parse user input
parser = IntentParser()
intent = parser.parse("I need a bed near the window")

# Convert to furniture plan format
extractor = ConstraintExtractor()
furniture_plan = extractor.to_furniture_plan_format(intent)
```

## Components

### `intent_parser.py`
Extracts structured intent from natural language:
- Furniture types mentioned
- Constraints and preferences  
- Lifestyle hints
- Spatial references
- Negations

### `furniture_extractor.py`
Resolves ambiguous furniture references:
- "place to work" → desk
- "seating for guests" → sofa
- "storage" → wardrobe

### `constraint_extractor.py`
Converts natural language constraints to structured format:
- "near window" → `near_window: true`
- "against wall" → `must_touch_wall: true`
- Lifestyle hints → implicit constraints

## Usage Examples

See `docs/NLP_SOLUTION_SUMMARY.md` for full documentation.

## Extending

To add new furniture keywords:
```python
# In intent_parser.py
FURNITURE_KEYWORDS = {
    'your_type': ['keyword1', 'keyword2', ...],
    ...
}
```

To add lifestyle mappings:
```python
# In furniture_extractor.py
LIFESTYLE_FURNITURE = {
    'your_lifestyle': ['furniture_type1', 'furniture_type2'],
    ...
}
```





