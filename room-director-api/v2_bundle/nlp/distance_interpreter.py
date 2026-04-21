"""
Shim for nlp.distance_interpreter.

The original module was referenced by refinement_handler.py and
reference_resolver.py but never written in main_v2. We provide the
minimum interface those callers expect:

  DistanceInterpreter().interpret(text, target_type) -> Optional[dict]

Returns a small dict with a resolved distance in meters, inferred from
phrases like 'near', 'far', 'close', or explicit measurements like
'0.5 m', '30 cm'. When nothing is inferable, returns None.

This unlocks refinement + reference-resolution paths in v2's NLP
without having to re-architect v2.
"""

import re
from typing import Any, Dict, Optional


# Qualitative distance buckets (meters)
_QUALITATIVE = {
    "touching": 0.0,
    "against": 0.0,
    "next to": 0.15,
    "beside": 0.2,
    "close": 0.3,
    "near": 0.4,
    "nearby": 0.4,
    "adjacent": 0.3,
    "far": 1.5,
    "away": 1.2,
    "opposite": 2.5,
}

# Unit conversions to meters
_UNIT_TO_M = {
    "m": 1.0,
    "meter": 1.0,
    "meters": 1.0,
    "metre": 1.0,
    "metres": 1.0,
    "cm": 0.01,
    "centimeter": 0.01,
    "centimeters": 0.01,
    "mm": 0.001,
    "ft": 0.3048,
    "feet": 0.3048,
    "foot": 0.3048,
    "in": 0.0254,
    "inch": 0.0254,
    "inches": 0.0254,
}


class DistanceInterpreter:
    """Interpret distance phrases in natural-language refinement text."""

    def interpret(
        self, text: str, target_type: Optional[str] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Extract a distance from `text`. Returns a dict or None.

        Output shape:
          {"meters": 0.3, "qualitative": "close", "confidence": "high"}

        or for numeric matches:
          {"meters": 0.5, "qualitative": None, "confidence": "high"}
        """
        if not text:
            return None
        lower = text.lower()

        # 1. Explicit numeric with unit: "0.5 m", "30cm", "2 feet"
        m = re.search(r"(\d+(?:\.\d+)?)\s*(m|meters?|metres?|cm|mm|ft|feet|foot|in|inch|inches)\b", lower)
        if m:
            value = float(m.group(1))
            unit = m.group(2)
            meters = value * _UNIT_TO_M.get(unit, 1.0)
            return {
                "meters": meters,
                "qualitative": None,
                "confidence": "high",
                "source": f"{value} {unit}",
            }

        # 2. Qualitative phrases
        for phrase, meters in _QUALITATIVE.items():
            if phrase in lower:
                return {
                    "meters": meters,
                    "qualitative": phrase,
                    "confidence": "medium",
                    "source": phrase,
                }

        return None
