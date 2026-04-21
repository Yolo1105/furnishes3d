"""
Ambiguity Detector - Identifies when user input is too vague and needs clarification.

Phase 5: Enhanced ambiguity detection with categorization and priority scoring.
"""

from typing import Dict, List, Optional, Any, Tuple
from enum import Enum
from dataclasses import dataclass
from nlp.intent_parser import ParsedIntent


class AmbiguityType(Enum):
    """Types of ambiguity"""
    FURNITURE_TYPE = "furniture_type"
    FURNITURE_COUNT = "furniture_count"
    SPATIAL_LOCATION = "spatial_location"
    DISTANCE = "distance"
    REFERENCE = "reference"
    CONSTRAINT = "constraint"
    LIFESTYLE = "lifestyle"
    AESTHETIC = "aesthetic"


class AmbiguitySeverity(Enum):
    """Severity of ambiguity"""
    CRITICAL = "critical"  # Cannot proceed without clarification
    IMPORTANT = "important"  # Strongly affects layout quality
    HELPFUL = "helpful"  # Would improve layout but can proceed


@dataclass
class AmbiguityIssue:
    """Represents a single ambiguity issue"""
    type: AmbiguityType
    severity: AmbiguitySeverity
    description: str
    affected_furniture: Optional[str] = None
    question_template_key: Optional[str] = None
    context: Optional[Dict[str, Any]] = None


class AmbiguityDetector:
    """Detects and categorizes ambiguity in user input"""
    
    def __init__(self):
        """Initialize ambiguity detector"""
        pass
    
    def detect_ambiguities(self, intent: ParsedIntent) -> List[AmbiguityIssue]:
        """
        Detect all ambiguities in parsed intent.
        
        Returns:
            List of AmbiguityIssue objects, sorted by severity
        """
        issues = []
        
        # Check furniture ambiguities
        issues.extend(self._detect_furniture_ambiguities(intent))
        
        # Check spatial ambiguities
        issues.extend(self._detect_spatial_ambiguities(intent))
        
        # Check constraint ambiguities
        issues.extend(self._detect_constraint_ambiguities(intent))
        
        # Check reference ambiguities
        issues.extend(self._detect_reference_ambiguities(intent))
        
        # Sort by severity (critical first)
        severity_order = {
            AmbiguitySeverity.CRITICAL: 0,
            AmbiguitySeverity.IMPORTANT: 1,
            AmbiguitySeverity.HELPFUL: 2
        }
        issues.sort(key=lambda x: severity_order[x.severity])
        
        return issues
    
    def _detect_furniture_ambiguities(self, intent: ParsedIntent) -> List[AmbiguityIssue]:
        """Detect furniture-related ambiguities"""
        issues = []
        
        # No furniture mentioned
        if not intent.furniture:
            issues.append(AmbiguityIssue(
                type=AmbiguityType.FURNITURE_TYPE,
                severity=AmbiguitySeverity.CRITICAL,
                description="No furniture type specified",
                question_template_key="furniture_type.general"
            ))
            return issues
        
        # Low confidence furniture (ambiguous type)
        for furniture in intent.furniture:
            if furniture.get('confidence') == 'low':
                f_type = furniture.get('type', 'unknown')
                mentioned_as = furniture.get('mentioned_as', '')
                
                if 'seating' in mentioned_as.lower():
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.FURNITURE_TYPE,
                        severity=AmbiguitySeverity.CRITICAL,
                        description=f"Ambiguous seating type: '{mentioned_as}'",
                        affected_furniture=f_type,
                        question_template_key="furniture_type.ambiguous_seating"
                    ))
                elif 'storage' in mentioned_as.lower():
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.FURNITURE_TYPE,
                        severity=AmbiguitySeverity.CRITICAL,
                        description=f"Ambiguous storage type: '{mentioned_as}'",
                        affected_furniture=f_type,
                        question_template_key="furniture_type.ambiguous_storage"
                    ))
                elif 'work' in mentioned_as.lower() or 'workspace' in mentioned_as.lower():
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.FURNITURE_TYPE,
                        severity=AmbiguitySeverity.CRITICAL,
                        description=f"Ambiguous workspace type: '{mentioned_as}'",
                        affected_furniture=f_type,
                        question_template_key="furniture_type.ambiguous_workspace"
                    ))
        
        # Missing count (when it matters)
        for furniture in intent.furniture:
            count = furniture.get('count', 1)
            f_type = furniture['type']
            
            # Some furniture types typically need count clarification
            if f_type in ['chair', 'bookshelf', 'nightstand'] and count == 1:
                # Check if context suggests multiple might be needed
                if f_type == 'chair' and any(f['type'] == 'table' for f in intent.furniture):
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.FURNITURE_COUNT,
                        severity=AmbiguitySeverity.IMPORTANT,
                        description=f"Count not specified for {f_type}",
                        affected_furniture=f_type,
                        question_template_key="quantity.furniture_count"
                    ))
        
        return issues
    
    def _detect_spatial_ambiguities(self, intent: ParsedIntent) -> List[AmbiguityIssue]:
        """Detect spatial location ambiguities"""
        issues = []
        
        # Vague spatial references
        if intent.spatial_references:
            for ref in intent.spatial_references:
                if 'corner' in ref.lower():
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.SPATIAL_LOCATION,
                        severity=AmbiguitySeverity.IMPORTANT,
                        description="Corner specified but which corner is unclear",
                        question_template_key="spatial_location.corner"
                    ))
                elif 'wall' in ref.lower() and 'other' not in ref.lower():
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.SPATIAL_LOCATION,
                        severity=AmbiguitySeverity.IMPORTANT,
                        description="Wall mentioned but which wall is unclear",
                        question_template_key="spatial_location.wall"
                    ))
                elif any(phrase in ref.lower() for phrase in ['over there', 'somewhere', 'anywhere']):
                    issues.append(AmbiguityIssue(
                        type=AmbiguityType.SPATIAL_LOCATION,
                        severity=AmbiguitySeverity.CRITICAL,
                        description="Location is too vague",
                        question_template_key="spatial_location.vague"
                    ))
        
        # Check constraints for spatial ambiguity
        if intent.constraints.get('preferred_position') == 'corner':
            issues.append(AmbiguityIssue(
                type=AmbiguityType.SPATIAL_LOCATION,
                severity=AmbiguitySeverity.IMPORTANT,
                description="Corner preferred but which corner not specified",
                question_template_key="spatial_location.corner"
            ))
        
        if intent.constraints.get('near_window') and not intent.constraints.get('preferred_window'):
            # Multiple windows possible
            issues.append(AmbiguityIssue(
                type=AmbiguityType.SPATIAL_LOCATION,
                severity=AmbiguitySeverity.HELPFUL,
                description="Near window specified but which window unclear",
                question_template_key="spatial_location.window"
            ))
        
        return issues
    
    def _detect_constraint_ambiguities(self, intent: ParsedIntent) -> List[AmbiguityIssue]:
        """Detect constraint ambiguities"""
        issues = []
        
        # Vague distance terms
        distance_phrases = ['not too close', 'somewhere in between', 'a bit away']
        for phrase in distance_phrases:
            if phrase in str(intent.constraints).lower():
                issues.append(AmbiguityIssue(
                    type=AmbiguityType.DISTANCE,
                    severity=AmbiguitySeverity.HELPFUL,
                    description=f"Distance term '{phrase}' is vague",
                    question_template_key="constraints.distance"
                ))
        
        # Facing constraint without target
        if intent.constraints.get('must_face') is True:  # True but not a specific target
            issues.append(AmbiguityIssue(
                type=AmbiguityType.CONSTRAINT,
                severity=AmbiguitySeverity.IMPORTANT,
                description="Facing direction specified but target is unclear",
                question_template_key="constraints.facing"
            ))
        
        return issues
    
    def _detect_reference_ambiguities(self, intent: ParsedIntent) -> List[AmbiguityIssue]:
        """Detect reference ambiguities (pronouns, etc.)"""
        issues = []
        
        # Check for pronouns that might be ambiguous
        pronouns = ['it', 'that', 'this', 'them', 'those']
        # This would need access to conversation context to fully detect
        # For now, we rely on ReferenceResolver to flag these
        
        return issues
    
    def needs_clarification(self, intent: ParsedIntent) -> bool:
        """Quick check if clarification is needed"""
        ambiguities = self.detect_ambiguities(intent)
        # Only critical and important ambiguities require clarification
        return any(
            a.severity in [AmbiguitySeverity.CRITICAL, AmbiguitySeverity.IMPORTANT]
            for a in ambiguities
        )


def example_usage():
    """Example of how AmbiguityDetector works"""
    from nlp.intent_parser import IntentParser
    
    parser = IntentParser()
    detector = AmbiguityDetector()
    
    test_cases = [
        "I want seating for guests",
        "Put something in the corner",
        "I need a desk near the window"
    ]
    
    for test in test_cases:
        intent = parser.parse(test)
        ambiguities = detector.detect_ambiguities(intent)
        print(f"\nInput: {test}")
        print(f"Ambiguities found: {len(ambiguities)}")
        for amb in ambiguities:
            print(f"  - {amb.type.value}: {amb.description} ({amb.severity.value})")


if __name__ == "__main__":
    example_usage()

