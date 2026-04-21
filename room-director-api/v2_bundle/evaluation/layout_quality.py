"""
Layout Quality Engine - Single source of truth for layout scoring.
Orchestrates LayoutEvaluator, IssueDetector, PathFinder, and PhysicsValidator.
"""
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, field
from core.furniture import Furniture
from evaluation.layout_evaluator import LayoutEvaluator, LayoutReport
from evaluation.issue_detector import IssueDetector
from evaluation.pathfinder import DynamicPathFinder
from evaluation.physics_validator import PhysicsValidator, ValidationResult
import yaml
from pathlib import Path


@dataclass
class QualityResult:
    """Result of layout quality evaluation"""
    total_score: float  # 0.0 to 1.0 (normalized)
    breakdown: Dict[str, float]  # dimension -> normalized score [0,1]
    violations: List[str]  # hard failures
    warnings: List[str]  # near-fail warnings
    explanations: List[str]  # human-readable reasons
    metadata: Dict[str, Any] = field(default_factory=dict)


class LayoutQualityScorer:
    """
    Unified quality scorer that orchestrates multiple evaluation modules.
    
    Score Dimensions (normalized to [0,1], then weighted):
    1. Accessibility - walkable paths, door clearance, reachable zones
    2. Functional adjacency - chair near table, desk near window, bed not blocking door
    3. Wall anchoring - beds/sofas touching wall when required
    4. Spacing/clearance - no cramped clusters, enough circulation
    5. Alignment - snap to walls, parallel edges, clean lines
    6. Space utilization - not too sparse (30-50% ideal), not overpacked
    7. Light/focal - sofa faces focal point; desk benefits from window
    8. Aesthetic profile - match "modern/cozy/minimal" if specified
    """
    
    def __init__(
        self,
        room_config: Dict[str, Any],
        weights_config_path: Optional[str] = None,
        optimization_objective: Optional[str] = None
    ):
        """
        Initialize quality scorer.
        
        Args:
            room_config: Room configuration
            weights_config_path: Path to weights config file
            optimization_objective: Optional optimization objective name
        """
        self.room_config = room_config
        
        # Initialize sub-modules
        self.layout_evaluator = LayoutEvaluator(
            room_config,
            weights_config_path,
            optimization_objective
        )
        self.issue_detector = IssueDetector(room_config)
        self.path_finder = DynamicPathFinder(room_config)
        self.physics_validator = PhysicsValidator(room_config)
        
        # Load weights
        self._load_weights(weights_config_path)
    
    def _load_weights(self, config_path: Optional[str]):
        """Load evaluation weights from YAML"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "evaluation_weights.yaml"
        
        if Path(config_path).exists():
            with open(config_path, 'r', encoding='utf-8') as f:
                config = yaml.safe_load(f)
                self.weights = config.get("weights", {})
        else:
            # Default weights matching LayoutEvaluator dimensions
            self.weights = {
                "walkability": 0.20,  # Maps to accessibility
                "light_access": 0.15,  # Maps to light/focal
                "space_efficiency": 0.15,  # Maps to space utilization
                "relationship_quality": 0.20,  # Maps to functional adjacency
                "aesthetic_balance": 0.15,  # Maps to alignment + aesthetic
                "traffic_flow": 0.10,  # Maps to spacing/clearance
                "feature_access": 0.05  # Maps to accessibility
            }
    
    def evaluate(self, layout: List[Furniture]) -> QualityResult:
        """
        Evaluate layout quality and return comprehensive result.
        
        Args:
            layout: List of placed furniture
        
        Returns:
            QualityResult with total score, breakdown, violations, and explanations
        """
        violations = []
        warnings = []
        explanations = []
        
        # Step 1: Hard constraint validation (must pass)
        validation_result = self.physics_validator.validate(layout)
        violations.extend(validation_result.violations)
        warnings.extend(validation_result.warnings)
        
        if not validation_result.is_valid:
            # If hard constraints fail, return minimal score
            return QualityResult(
                total_score=0.0,
                breakdown={},
                violations=violations,
                warnings=warnings,
                explanations=["Layout fails hard constraints (bounds, collisions, door clearance)"],
                metadata={"valid": False}
            )
        
        # Step 2: Dimension scoring using LayoutEvaluator
        layout_report = self.layout_evaluator.evaluate(layout)
        
        # Map LayoutEvaluator dimensions to our unified dimensions
        dimension_scores = {}
        
        # Accessibility (from walkability + feature_access)
        walkability_score = layout_report.dimension_scores.get("walkability", 
            self.layout_evaluator._evaluate_walkability(layout)).score
        feature_score = layout_report.dimension_scores.get("feature_access",
            self.layout_evaluator._evaluate_feature_access(layout)).score
        dimension_scores["accessibility"] = (walkability_score * 0.7 + feature_score * 0.3)
        
        # Functional adjacency (from relationship_quality)
        relationship_score = layout_report.dimension_scores.get("relationship_quality",
            self.layout_evaluator._evaluate_relationship_quality(layout)).score
        dimension_scores["functional_adjacency"] = relationship_score
        
        # Wall anchoring (check if required items touch walls)
        wall_anchoring_score = self._evaluate_wall_anchoring(layout)
        dimension_scores["wall_anchoring"] = wall_anchoring_score
        
        # Spacing/clearance (from traffic_flow + spacing checks)
        traffic_score = layout_report.dimension_scores.get("traffic_flow",
            self.layout_evaluator._evaluate_traffic_flow(layout)).score
        spacing_score = self._evaluate_spacing(layout)
        dimension_scores["spacing_clearance"] = (traffic_score * 0.6 + spacing_score * 0.4)
        
        # Alignment (from aesthetic_balance)
        aesthetic_score = layout_report.dimension_scores.get("aesthetic_balance",
            self.layout_evaluator._evaluate_aesthetic_balance(layout)).score
        alignment_score = self._evaluate_alignment(layout)
        dimension_scores["alignment"] = (aesthetic_score * 0.5 + alignment_score * 0.5)
        
        # Space utilization (from space_efficiency)
        space_score = layout_report.dimension_scores.get("space_efficiency",
            self.layout_evaluator._evaluate_space_efficiency(layout)).score
        dimension_scores["space_utilization"] = space_score
        
        # Light/focal (from light_access)
        light_score = layout_report.dimension_scores.get("light_access",
            self.layout_evaluator._evaluate_light_access(layout)).score
        focal_score = self._evaluate_focal_points(layout)
        dimension_scores["light_focal"] = (light_score * 0.7 + focal_score * 0.3)
        
        # Aesthetic profile (if specified in room_config)
        aesthetic_profile_score = self._evaluate_aesthetic_profile(layout)
        dimension_scores["aesthetic_profile"] = aesthetic_profile_score
        
        # Step 3: Issue detection
        detected_issues = self.issue_detector.detect_all_issues(layout)
        for issue in detected_issues:
            if issue.severity.value == "high":
                violations.append(issue.description)
            else:
                warnings.append(issue.description)
        
        # Step 4: Calculate weighted total score
        # Normalize weights to sum to 1.0
        weight_sum = sum(self.weights.values())
        normalized_weights = {k: v / weight_sum if weight_sum > 0 else v 
                             for k, v in self.weights.items()}
        
        # Map our dimensions to evaluator weights
        dimension_weights = {
            "accessibility": normalized_weights.get("walkability", 0.20) + 
                           normalized_weights.get("feature_access", 0.05),
            "functional_adjacency": normalized_weights.get("relationship_quality", 0.20),
            "wall_anchoring": 0.10,  # Default weight
            "spacing_clearance": normalized_weights.get("traffic_flow", 0.10),
            "alignment": normalized_weights.get("aesthetic_balance", 0.15) * 0.5,
            "space_utilization": normalized_weights.get("space_efficiency", 0.15),
            "light_focal": normalized_weights.get("light_access", 0.15),
            "aesthetic_profile": normalized_weights.get("aesthetic_balance", 0.15) * 0.5
        }
        
        # Normalize dimension weights
        dim_weight_sum = sum(dimension_weights.values())
        dimension_weights = {k: v / dim_weight_sum if dim_weight_sum > 0 else v 
                           for k, v in dimension_weights.items()}
        
        total_score = sum(
            dimension_scores.get(dim, 0.0) * dimension_weights.get(dim, 0.0)
            for dim in dimension_scores.keys()
        )
        
        # Step 5: Generate explanations
        explanations = self._generate_explanations(dimension_scores, layout_report, detected_issues)
        
        return QualityResult(
            total_score=total_score,
            breakdown=dimension_scores,
            violations=violations,
            warnings=warnings,
            explanations=explanations,
            metadata={
                "overall_score": layout_report.overall_score,
                "furniture_count": len(layout),
                "valid": True
            }
        )
    
    def _evaluate_wall_anchoring(self, layout: List[Furniture]) -> float:
        """Evaluate if required items touch walls"""
        room_w = self.room_config.get("room_width", 10)
        room_h = self.room_config.get("room_height", 8)
        wall_threshold = 0.1  # Within 10cm of wall
        
        items_requiring_wall = ['bed', 'sofa', 'wardrobe', 'desk', 'bookshelf']
        score = 1.0
        penalty = 0.2  # Penalty per violation
        
        for item in layout:
            if item.type in items_requiring_wall:
                touches_wall = (
                    item.x < wall_threshold or
                    item.y < wall_threshold or
                    item.x + item.width > room_w - wall_threshold or
                    item.y + item.height > room_h - wall_threshold
                )
                if not touches_wall:
                    score -= penalty
        
        return max(0.0, min(1.0, score))
    
    def _evaluate_spacing(self, layout: List[Furniture]) -> float:
        """Evaluate spacing between furniture"""
        min_spacing = 0.6  # Minimum comfortable spacing
        score = 1.0
        
        for i, item1 in enumerate(layout):
            for item2 in layout[i+1:]:
                # Calculate center-to-center distance
                cx1 = item1.x + item1.width / 2
                cy1 = item1.y + item1.height / 2
                cx2 = item2.x + item2.width / 2
                cy2 = item2.y + item2.height / 2
                
                distance = ((cx1 - cx2)**2 + (cy1 - cy2)**2)**0.5
                
                if distance < min_spacing:
                    score -= 0.1  # Penalty for cramped spacing
        
        return max(0.0, min(1.0, score))
    
    def _evaluate_alignment(self, layout: List[Furniture]) -> float:
        """Evaluate alignment to grid and walls"""
        grid_size = 0.5  # From constants
        score = 0.0
        aligned_count = 0
        
        for item in layout:
            # Check if x or y aligns to grid
            x_aligned = abs(item.x - round(item.x / grid_size) * grid_size) < 0.1
            y_aligned = abs(item.y - round(item.y / grid_size) * grid_size) < 0.1
            
            if x_aligned or y_aligned:
                aligned_count += 1
        
        if layout:
            score = aligned_count / len(layout)
        
        return score
    
    def _evaluate_focal_points(self, layout: List[Furniture]) -> float:
        """Evaluate if sofas/TVs face focal points"""
        # Simple check: sofa should face room center or TV
        room_center = (
            self.room_config.get("room_width", 10) / 2,
            self.room_config.get("room_height", 8) / 2
        )
        
        sofas = [f for f in layout if f.type == 'sofa']
        tvs = [f for f in layout if f.type in ['tv', 'tv_stand']]
        
        if not sofas:
            return 1.0  # No sofas to evaluate
        
        score = 0.0
        for sofa in sofas:
            sofa_center = (sofa.x + sofa.width / 2, sofa.y + sofa.height / 2)
            # Check if sofa faces room center or TV
            if tvs:
                tv = tvs[0]
                tv_center = (tv.x + tv.width / 2, tv.y + tv.height / 2)
                # Simple facing check: sofa should be on opposite side
                facing_score = 0.5  # Placeholder - could be more sophisticated
                score += facing_score
            else:
                # Face room center
                score += 0.5
        
        return score / len(sofas) if sofas else 1.0
    
    def _evaluate_aesthetic_profile(self, layout: List[Furniture]) -> float:
        """Evaluate match to aesthetic profile if specified"""
        aesthetic_profile = self.room_config.get("aesthetic_profile")
        if not aesthetic_profile:
            return 1.0  # No profile specified, neutral score
        
        # Placeholder: could check furniture types, colors, arrangements
        # For now, return neutral score
        return 0.8
    
    def _generate_explanations(
        self,
        dimension_scores: Dict[str, float],
        layout_report: LayoutReport,
        detected_issues: List
    ) -> List[str]:
        """Generate human-readable explanations"""
        explanations = []
        
        # Top strengths
        sorted_dims = sorted(dimension_scores.items(), key=lambda x: x[1], reverse=True)
        top_strengths = sorted_dims[:2]
        for dim, score in top_strengths:
            if score > 0.8:
                explanations.append(f"Strong {dim.replace('_', ' ')} (score: {score:.2f})")
        
        # Top weaknesses
        top_weaknesses = sorted_dims[-2:]
        for dim, score in top_weaknesses:
            if score < 0.5:
                explanations.append(f"Weak {dim.replace('_', ' ')} (score: {score:.2f})")
        
        # Key issues
        high_severity_issues = [i for i in detected_issues if i.severity.value == "high"]
        if high_severity_issues:
            explanations.append(f"{len(high_severity_issues)} high-severity issues detected")
        
        return explanations

