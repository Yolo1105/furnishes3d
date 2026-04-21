"""
Layout Evaluator - Evaluates existing layouts and provides diagnostic reports.

Phase 2: Scores layouts across multiple dimensions and identifies issues.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
from core.furniture import Furniture
from core.room import Room
import math
import yaml
from pathlib import Path
from common.geom_rect import distance_point_to_rect


@dataclass
class DimensionScore:
    """Score for a single evaluation dimension"""
    name: str
    score: float  # 0.0 to 1.0
    weight: float = 1.0
    issues: List[str] = field(default_factory=list)
    description: str = ""


@dataclass
class LayoutReport:
    """Comprehensive layout evaluation report"""
    overall_score: float  # 0.0 to 100.0
    dimension_scores: Dict[str, DimensionScore]
    prioritized_issues: List[Dict[str, Any]]
    improvement_suggestions: List[Dict[str, Any]] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)


class LayoutEvaluator:
    """Evaluates layouts across multiple quality dimensions"""
    
    def __init__(
        self,
        room_config: Dict[str, Any],
        weights_config_path: Optional[str] = None,
        optimization_objective: Optional[str] = None
    ):
        """
        Initialize with room config and evaluation weights.
        
        Args:
            room_config: Room configuration
            weights_config_path: Path to weights config file
            optimization_objective: Optional optimization objective name (e.g., "spacious", "natural_light")
        """
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 8)
        self.windows = room_config.get("windows", [])
        self.doors = room_config.get("doors", [])
        self.optimization_objective = optimization_objective
        self._load_weights(weights_config_path)
        
        # Load optimization objectives if specified
        if optimization_objective:
            try:
                from evaluation.optimization_objectives import OptimizationObjectivesManager
                self.objectives_manager = OptimizationObjectivesManager()
                # Apply objective weights to base weights
                self.weights = self.objectives_manager.apply_objective_weights(
                    optimization_objective,
                    self.weights
                )
            except ImportError:
                # Fallback if objectives module not available
                pass
    
    def _load_weights(self, config_path: Optional[str]):
        """Load evaluation weights from YAML"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "evaluation_weights.yaml"
        
        if Path(config_path).exists():
            with open(config_path, 'r', encoding='utf-8') as f:
                config = yaml.safe_load(f)
                self.weights = config.get("weights", {})
                self.severity_thresholds = config.get("severity_thresholds", {})
        else:
            # Default weights
            self.weights = {
                "walkability": 0.20,
                "light_access": 0.15,
                "space_efficiency": 0.15,
                "relationship_quality": 0.20,
                "aesthetic_balance": 0.15,
                "traffic_flow": 0.10,
                "feature_access": 0.05
            }
            self.severity_thresholds = {
                "high": 0.3,  # Score below 0.3 = high severity
                "medium": 0.5,
                "low": 0.7
            }
    
    def evaluate(self, furniture_list: List[Furniture]) -> LayoutReport:
        """
        Evaluate a layout and generate comprehensive report.
        
        Args:
            furniture_list: List of placed furniture
            
        Returns:
            LayoutReport with scores and issues
        """
        dimension_scores = {}
        
        # Evaluate each dimension
        dimension_scores["walkability"] = self._evaluate_walkability(furniture_list)
        dimension_scores["light_access"] = self._evaluate_light_access(furniture_list)
        dimension_scores["space_efficiency"] = self._evaluate_space_efficiency(furniture_list)
        dimension_scores["relationship_quality"] = self._evaluate_relationship_quality(furniture_list)
        dimension_scores["aesthetic_balance"] = self._evaluate_aesthetic_balance(furniture_list)
        dimension_scores["traffic_flow"] = self._evaluate_traffic_flow(furniture_list)
        dimension_scores["feature_access"] = self._evaluate_feature_access(furniture_list)
        
        # Calculate overall score (weighted average)
        # Normalize weights to ensure they sum to 1.0
        weight_sum = sum(self.weights.values())
        normalized_weights = {k: v / weight_sum if weight_sum > 0 else v for k, v in self.weights.items()}
        
        overall_score = sum(
            dim.score * normalized_weights.get(dim.name, 1.0 / len(dimension_scores))
            for dim in dimension_scores.values()
        ) * 100.0  # Convert to 0-100 scale
        
        # Prioritize issues
        prioritized_issues = self._prioritize_issues(dimension_scores)
        
        return LayoutReport(
            overall_score=overall_score,
            dimension_scores=dimension_scores,
            prioritized_issues=prioritized_issues,
            metadata={
                "furniture_count": len(furniture_list),
                "room_size": (self.room_w, self.room_h)
            }
        )
    
    def _evaluate_walkability(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate walkability (paths, bottlenecks)"""
        issues = []
        score = 1.0
        
        # Check door accessibility
        if self.doors:
            door_pos = (self.doors[0][0], self.doors[0][1])
            for furn in furniture_list:
                # Check if furniture blocks door
                door_blocked = self._check_door_blocked(door_pos, furn)
                if door_blocked:
                    issues.append(f"{furn.id} ({furn.type}) blocks door")
                    score -= 0.2
        
        # Check for narrow passages
        narrow_passages = self._find_narrow_passages(furniture_list)
        if narrow_passages:
            issues.append(f"{len(narrow_passages)} narrow passage(s) detected")
            score -= 0.1 * len(narrow_passages)
        
        score = max(0.0, min(1.0, score))
        
        return DimensionScore(
            name="walkability",
            score=score,
            weight=self.weights.get("walkability", 0.20),
            issues=issues,
            description="Path quality and accessibility"
        )
    
    def _check_door_blocked(self, door_pos: Tuple[float, float], furniture: Furniture) -> bool:
        """Check if furniture blocks door"""
        door_x, door_y = door_pos
        door_w = 1.0  # Default door width
        door_h = 2.0  # Default door height
        
        # Check overlap with door zone
        return not (
            furniture.x + furniture.width <= door_x or
            furniture.x >= door_x + door_w or
            furniture.y + furniture.height <= door_y or
            furniture.y >= door_y + door_h
        )
    
    def _find_narrow_passages(self, furniture_list: List[Furniture]) -> List[Dict[str, Any]]:
        """Find narrow passages between furniture"""
        narrow_passages = []
        min_passage_width = 0.6  # Minimum comfortable passage width
        
        for i, f1 in enumerate(furniture_list):
            for f2 in furniture_list[i+1:]:
                # Calculate gap between furniture
                gap = self._calculate_gap(f1, f2)
                if 0 < gap < min_passage_width:
                    narrow_passages.append({
                        "between": (f1.id, f2.id),
                        "width": gap
                    })
        
        return narrow_passages
    
    def _calculate_gap(self, f1: Furniture, f2: Furniture) -> float:
        """Calculate minimum gap between two furniture items"""
        # Horizontal gap
        if f1.x + f1.width <= f2.x:
            h_gap = f2.x - (f1.x + f1.width)
        elif f2.x + f2.width <= f1.x:
            h_gap = f1.x - (f2.x + f2.width)
        else:
            h_gap = 0
        
        # Vertical gap
        if f1.y + f1.height <= f2.y:
            v_gap = f2.y - (f1.y + f1.height)
        elif f2.y + f2.height <= f1.y:
            v_gap = f1.y - (f2.y + f2.height)
        else:
            v_gap = 0
        
        # Return minimum gap (the narrowest passage)
        if h_gap > 0 and v_gap > 0:
            return min(h_gap, v_gap)
        elif h_gap > 0:
            return h_gap
        elif v_gap > 0:
            return v_gap
        else:
            return 0  # Overlapping
    
    def _evaluate_light_access(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate natural light access for activity furniture"""
        issues = []
        score = 1.0
        
        # Furniture that benefits from light
        light_loving = ['desk', 'table', 'chair', 'reading_chair', 'armchair']
        
        for furn in furniture_list:
            if furn.type in light_loving:
                # Check distance to nearest window
                min_window_dist = self._distance_to_nearest_window(furn)
                if min_window_dist > 3.0:  # More than 3m from window
                    issues.append(f"{furn.id} ({furn.type}) is far from windows ({min_window_dist:.1f}m)")
                    score -= 0.15
        
        score = max(0.0, min(1.0, score))
        
        return DimensionScore(
            name="light_access",
            score=score,
            weight=self.weights.get("light_access", 0.15),
            issues=issues,
            description="Natural light access for activities"
        )
    
    def _distance_to_nearest_window(self, furniture: Furniture) -> float:
        """Calculate distance to nearest window using edge distance"""
        if not self.windows:
            return float('inf')
        
        furn_center_x = furniture.x + furniture.width / 2
        furn_center_y = furniture.y + furniture.height / 2
        
        min_dist = float('inf')
        for window in self.windows:
            if isinstance(window, (list, tuple)) and len(window) >= 4:
                # Use rectangle format [x, y, w, h] with edge distance
                window_rect = tuple(window[:4])
                dist = distance_point_to_rect(furn_center_x, furn_center_y, window_rect)
                min_dist = min(min_dist, dist)
            elif isinstance(window, (list, tuple)) and len(window) == 2:
                # Backward compatibility: point format
                wx, wy = window[0], window[1]
                dist = math.sqrt((furn_center_x - wx)**2 + (furn_center_y - wy)**2)
                min_dist = min(min_dist, dist)
        
        return min_dist
    
    def _evaluate_space_efficiency(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate space utilization and breathing room"""
        issues = []
        
        # Calculate furniture coverage
        total_furniture_area = sum(f.width * f.height for f in furniture_list)
        room_area = self.room_w * self.room_h
        coverage_ratio = total_furniture_area / room_area
        
        # Ideal coverage is 30-50%
        if coverage_ratio < 0.3:
            issues.append(f"Room is underutilized ({coverage_ratio*100:.1f}% coverage)")
            score = 0.5 + (coverage_ratio / 0.3) * 0.5
        elif coverage_ratio > 0.5:
            issues.append(f"Room is overcrowded ({coverage_ratio*100:.1f}% coverage)")
            score = 1.0 - ((coverage_ratio - 0.5) / 0.5) * 0.5
        else:
            score = 1.0
        
        # Check breathing room (center clearance)
        center_clearance = self._calculate_center_clearance(furniture_list)
        if center_clearance < 1.0:
            issues.append(f"Room center is cramped (clearance: {center_clearance:.1f}m)")
            score *= 0.8
        
        score = max(0.0, min(1.0, score))
        
        return DimensionScore(
            name="space_efficiency",
            score=score,
            weight=self.weights.get("space_efficiency", 0.15),
            issues=issues,
            description="Space utilization and breathing room"
        )
    
    def _calculate_center_clearance(self, furniture_list: List[Furniture]) -> float:
        """Calculate minimum distance from room center to furniture"""
        room_center_x = self.room_w / 2
        room_center_y = self.room_h / 2
        
        min_distance = float('inf')
        for furn in furniture_list:
            furn_center_x = furn.x + furn.width / 2
            furn_center_y = furn.y + furn.height / 2
            
            distance = math.sqrt(
                (furn_center_x - room_center_x)**2 +
                (furn_center_y - room_center_y)**2
            )
            
            # Subtract furniture radius
            furn_radius = math.sqrt(furn.width**2 + furn.height**2) / 2
            clearance = distance - furn_radius
            
            min_distance = min(min_distance, clearance)
        
        return max(0.0, min_distance)
    
    def _evaluate_relationship_quality(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate furniture relationship quality (pairs, groupings)"""
        issues = []
        score = 1.0
        
        # Check desk + chair relationship
        desks = [f for f in furniture_list if f.type == 'desk']
        chairs = [f for f in furniture_list if f.type == 'chair']
        
        for desk in desks:
            # Find nearest chair
            if chairs:
                min_chair_dist = min(
                    math.sqrt((desk.x + desk.width/2 - (c.x + c.width/2))**2 +
                             (desk.y + desk.height/2 - (c.y + c.height/2))**2)
                    for c in chairs
                )
                if min_chair_dist > 1.0:  # Chair should be within 1m
                    issues.append(f"Desk {desk.id} has no nearby chair (nearest: {min_chair_dist:.1f}m)")
                    score -= 0.2
        
        # Check bed + nightstand relationship
        beds = [f for f in furniture_list if f.type == 'bed']
        nightstands = [f for f in furniture_list if f.type == 'nightstand']
        
        for bed in beds:
            if nightstands:
                min_ns_dist = min(
                    math.sqrt((bed.x + bed.width/2 - (ns.x + ns.width/2))**2 +
                             (bed.y + bed.height/2 - (ns.y + ns.height/2))**2)
                    for ns in nightstands
                )
                if min_ns_dist > 1.0:
                    issues.append(f"Bed {bed.id} has no nearby nightstand (nearest: {min_ns_dist:.1f}m)")
                    score -= 0.15
        
        score = max(0.0, min(1.0, score))
        
        return DimensionScore(
            name="relationship_quality",
            score=score,
            weight=self.weights.get("relationship_quality", 0.20),
            issues=issues,
            description="Furniture pairs and groupings"
        )
    
    def _evaluate_aesthetic_balance(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate aesthetic balance (symmetry, alignment, proportion)"""
        issues = []
        score = 1.0
        
        # Check symmetry for paired items (nightstands)
        nightstands = [f for f in furniture_list if f.type == 'nightstand']
        beds = [f for f in furniture_list if f.type == 'bed']
        
        if len(nightstands) == 2 and beds:
            bed = beds[0]
            ns1, ns2 = nightstands[0], nightstands[1]
            
            # Check if symmetric around bed
            bed_center_x = bed.x + bed.width / 2
            dist1 = abs((ns1.x + ns1.width/2) - bed_center_x)
            dist2 = abs((ns2.x + ns2.width/2) - bed_center_x)
            
            if abs(dist1 - dist2) > 0.3:  # More than 30cm asymmetry
                issues.append("Nightstands are not symmetric around bed")
                score -= 0.2
        
        # Check visual weight balance
        balance_score = self._calculate_visual_balance(furniture_list)
        if balance_score < 0.7:
            issues.append("Visual weight is unbalanced across room")
            score *= balance_score
        
        score = max(0.0, min(1.0, score))
        
        return DimensionScore(
            name="aesthetic_balance",
            score=score,
            weight=self.weights.get("aesthetic_balance", 0.15),
            issues=issues,
            description="Aesthetic balance and symmetry"
        )
    
    def _calculate_visual_balance(self, furniture_list: List[Furniture]) -> float:
        """Calculate visual weight balance"""
        if not furniture_list:
            return 1.0
        
        room_center_x = self.room_w / 2
        room_center_y = self.room_h / 2
        
        # Calculate center of gravity
        total_weight = 0.0
        weighted_x = 0.0
        weighted_y = 0.0
        
        for furn in furniture_list:
            area = furn.width * furn.height
            weight = area  # Visual weight = area
            total_weight += weight
            weighted_x += (furn.x + furn.width/2) * weight
            weighted_y += (furn.y + furn.height/2) * weight
        
        if total_weight == 0:
            return 1.0
        
        cog_x = weighted_x / total_weight
        cog_y = weighted_y / total_weight
        
        # Distance from room center
        distance = math.sqrt(
            (cog_x - room_center_x)**2 +
            (cog_y - room_center_y)**2
        )
        
        # Normalize by room diagonal
        room_diagonal = math.sqrt(self.room_w**2 + self.room_h**2)
        normalized_distance = distance / room_diagonal
        
        # Score: closer to center = better
        return 1.0 - min(normalized_distance, 1.0)
    
    def _evaluate_traffic_flow(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate traffic flow quality"""
        issues = []
        score = 1.0
        
        # Use traffic flow analyzer if available
        try:
            from generation.traffic_flow import TrafficFlowAnalyzer
            analyzer = TrafficFlowAnalyzer(self.room_config)
            flow_score, flow_issues = analyzer.score_traffic_flow(furniture_list)
            score = flow_score
            if flow_issues:
                issues.extend(flow_issues[:3])  # Top 3 issues
        except ImportError:
            # Fallback: simple check
            pass
        
        return DimensionScore(
            name="traffic_flow",
            score=score,
            weight=self.weights.get("traffic_flow", 0.10),
            issues=issues,
            description="Traffic flow and path quality"
        )
    
    def _evaluate_feature_access(self, furniture_list: List[Furniture]) -> DimensionScore:
        """Evaluate access to room features (outlets, switches, vents)"""
        issues = []
        score = 1.0
        
        # Check outlet access for desk/TV
        room_features = self.room_config.get("room_features", {})
        outlets = room_features.get("outlets", [])
        
        if outlets:
            for furn in furniture_list:
                if furn.type in ['desk', 'tv_stand']:
                    min_outlet_dist = min(
                        math.sqrt((furn.x + furn.width/2 - outlet[0])**2 +
                                 (furn.y + furn.height/2 - outlet[1])**2)
                        for outlet in outlets
                    )
                    if min_outlet_dist > 2.0:
                        issues.append(f"{furn.id} ({furn.type}) is far from outlets ({min_outlet_dist:.1f}m)")
                        score -= 0.1
        
        score = max(0.0, min(1.0, score))
        
        return DimensionScore(
            name="feature_access",
            score=score,
            weight=self.weights.get("feature_access", 0.05),
            issues=issues,
            description="Access to room features"
        )
    
    def _prioritize_issues(self, dimension_scores: Dict[str, DimensionScore]) -> List[Dict[str, Any]]:
        """Prioritize issues by severity and impact"""
        all_issues = []
        
        for dim_name, dim_score in dimension_scores.items():
            for issue in dim_score.issues:
                # Calculate severity based on score
                if dim_score.score < self.severity_thresholds.get("high", 0.3):
                    severity = "HIGH"
                elif dim_score.score < self.severity_thresholds.get("medium", 0.5):
                    severity = "MEDIUM"
                else:
                    severity = "LOW"
                
                all_issues.append({
                    "severity": severity,
                    "description": issue,
                    "dimension": dim_name,
                    "dimension_score": dim_score.score,
                    "fix_effort": "MODERATE"  # Default, can be refined
                })
        
        # Sort by severity (HIGH first), then by dimension score (lowest first)
        all_issues.sort(key=lambda x: (
            0 if x["severity"] == "HIGH" else 1 if x["severity"] == "MEDIUM" else 2,
            x["dimension_score"]
        ))
        
        return all_issues


def example_usage():
    """Example of layout evaluation"""
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],
        "doors": [[0, 0, 1, 2]]
    }
    
    evaluator = LayoutEvaluator(room_config)
    
    furniture_list = [
        Furniture(id="bed_1", type="bed", x=3, y=2, width=2, height=1.5, rotation=0),
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0),
        Furniture(id="chair_1", type="chair", x=2.5, y=1, width=0.5, height=0.5, rotation=0)
    ]
    
    report = evaluator.evaluate(furniture_list)
    
    print(f"Overall Score: {report.overall_score:.1f}/100")
    print("\nDimension Scores:")
    for dim_name, dim_score in report.dimension_scores.items():
        print(f"  {dim_name}: {dim_score.score:.2f}")
        if dim_score.issues:
            for issue in dim_score.issues:
                print(f"    - {issue}")
    
    print("\nPrioritized Issues:")
    for issue in report.prioritized_issues[:5]:
        print(f"  [{issue['severity']}] {issue['description']}")


if __name__ == "__main__":
    example_usage()



