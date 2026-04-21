"""
Traffic Flow Optimization - Optimizes for natural movement patterns.

Phase 4: Models common paths (door→bed, bed→bathroom) and penalizes bottlenecks.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass
from core.furniture import Furniture
import yaml
from pathlib import Path
import math


@dataclass
class TrafficPath:
    """Defines a traffic path with origin and destination"""
    origin: Tuple[float, float]  # (x, y)
    destination: Tuple[float, float]  # (x, y)
    frequency: str  # HIGH, MEDIUM, LOW
    importance: float  # 0.0 to 1.0
    min_width: float  # Minimum path width in meters
    description: str = ""


class TrafficFlowAnalyzer:
    """Analyzes and scores traffic flow in layouts"""
    
    def __init__(self, room_config: Dict[str, Any], traffic_patterns_config_path: Optional[str] = None):
        """Initialize with room config and traffic patterns"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 10)
        self.doors = room_config.get("doors", [])
        self.traffic_paths: List[TrafficPath] = []
        self._load_traffic_patterns(traffic_patterns_config_path)
    
    def _load_traffic_patterns(self, config_path: Optional[str]):
        """Load traffic patterns from YAML configuration"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "traffic_patterns.yaml"
        
        if not Path(config_path).exists():
            # Use default traffic patterns
            self._load_default_traffic_patterns()
            return
        
        with open(config_path, 'r', encoding='utf-8') as f:
            config = yaml.safe_load(f)
        
        room_type = self.room_config.get("room_type", "bedroom")
        patterns = config.get(room_type, config.get("default", []))
        
        for pattern in patterns:
            origin = tuple(pattern['origin'])
            destination = tuple(pattern['destination'])
            frequency = pattern.get('frequency', 'MEDIUM')
            importance = pattern.get('importance', 0.5)
            min_width = pattern.get('min_width', 0.6)
            description = pattern.get('description', '')
            
            self.traffic_paths.append(TrafficPath(
                origin=origin,
                destination=destination,
                frequency=frequency,
                importance=importance,
                min_width=min_width,
                description=description
            ))
    
    def _load_default_traffic_patterns(self):
        """Load default traffic patterns if YAML doesn't exist"""
        # Get door position
        door_pos = (0, 0)
        if self.doors and isinstance(self.doors[0], (list, tuple)):
            door_pos = (self.doors[0][0], self.doors[0][1])
        
        # Default patterns for bedroom
        self.traffic_paths = [
            TrafficPath(
                origin=door_pos,
                destination=(self.room_w / 2, self.room_h / 2),  # Approximate bed position
                frequency='HIGH',
                importance=0.9,
                min_width=0.6,
                description="Door to bed (nighttime navigation)"
            ),
            TrafficPath(
                origin=(self.room_w / 2, self.room_h / 2),  # Bed
                destination=(self.room_w - 1, 0),  # Approximate bathroom
                frequency='HIGH',
                importance=0.8,
                min_width=0.6,
                description="Bed to bathroom"
            ),
        ]
    
    def update_paths_for_furniture(self, placed_furniture: List[Furniture]):
        """Update traffic paths based on placed furniture"""
        # Find bed position
        beds = [f for f in placed_furniture if f.type == 'bed']
        if beds:
            bed = beds[0]
            bed_center = (bed.x + bed.width / 2, bed.y + bed.height / 2)
            
            # Update door-to-bed path
            door_pos = (0, 0)
            if self.doors and isinstance(self.doors[0], (list, tuple)):
                door_pos = (self.doors[0][0], self.doors[0][1])
            
            # Update or add door-to-bed path
            door_to_bed = next(
                (p for p in self.traffic_paths if 'Door to bed' in p.description),
                None
            )
            if door_to_bed:
                door_to_bed.destination = bed_center
            else:
                self.traffic_paths.append(TrafficPath(
                    origin=door_pos,
                    destination=bed_center,
                    frequency='HIGH',
                    importance=0.9,
                    min_width=0.6,
                    description="Door to bed (nighttime navigation)"
                ))
    
    def simulate_path(
        self,
        origin: Tuple[float, float],
        destination: Tuple[float, float],
        placed_furniture: List[Furniture],
        min_width: float
    ) -> Tuple[bool, float, Optional[str]]:
        """
        Simulate a walking path and check if it's clear.
        
        Returns:
            (is_clear, path_quality_score, reason_if_blocked)
        """
        # Simple straight-line path check
        # In a full implementation, this would use A* or similar pathfinding
        
        # Check if direct line is blocked
        dx = destination[0] - origin[0]
        dy = destination[1] - origin[1]
        distance = math.sqrt(dx**2 + dy**2)
        
        if distance < 0.1:
            return True, 1.0, None
        
        # Sample points along the path
        num_samples = max(10, int(distance / 0.2))
        step_x = dx / num_samples
        step_y = dy / num_samples
        
        min_clearance = float('inf')
        blocked = False
        blocking_furniture = None
        
        for i in range(num_samples + 1):
            x = origin[0] + i * step_x
            y = origin[1] + i * step_y
            
            # Check clearance to nearest furniture
            for furn in placed_furniture:
                # Calculate distance to furniture
                furn_center_x = furn.x + furn.width / 2
                furn_center_y = furn.y + furn.height / 2
                
                dist_to_furn = math.sqrt(
                    (x - furn_center_x)**2 + (y - furn_center_y)**2
                )
                
                # Check if too close (within furniture bounds + clearance)
                furn_radius = math.sqrt(furn.width**2 + furn.height**2) / 2 + min_width / 2
                
                if dist_to_furn < furn_radius:
                    blocked = True
                    blocking_furniture = furn.type
                    break
                
                # Track minimum clearance
                clearance = dist_to_furn - furn_radius
                min_clearance = min(min_clearance, clearance)
            
            if blocked:
                break
        
        if blocked:
            return False, 0.0, f"Blocked by {blocking_furniture}"
        
        # Score path quality based on clearance
        # More clearance = better score
        quality_score = min(1.0, min_clearance / (min_width * 2))
        
        return True, quality_score, None
    
    def score_traffic_flow(
        self,
        placed_furniture: List[Furniture]
    ) -> Tuple[float, List[str]]:
        """
        Score overall traffic flow quality.
        
        Returns:
            (score, list_of_issues)
        """
        # Update paths based on current furniture
        self.update_paths_for_furniture(placed_furniture)
        
        total_score = 0.0
        total_weight = 0.0
        issues = []
        
        for path in self.traffic_paths:
            is_clear, quality, reason = self.simulate_path(
                path.origin,
                path.destination,
                placed_furniture,
                path.min_width
            )
            
            if not is_clear:
                issues.append(f"{path.description}: {reason}")
                # Penalize blocked paths heavily
                path_score = 0.0
            else:
                path_score = quality
            
            # Weight by importance
            weight = path.importance
            total_score += path_score * weight
            total_weight += weight
        
        if total_weight > 0:
            final_score = total_score / total_weight
        else:
            final_score = 1.0
        
        return final_score, issues
    
    def score_candidate_position(
        self,
        candidate_x: float,
        candidate_y: float,
        furniture_width: float,
        furniture_height: float,
        placed_furniture: List[Furniture]
    ) -> float:
        """
        Score how a candidate position affects traffic flow.
        
        Returns:
            Penalty score (higher = worse for traffic flow)
        """
        # Create temporary furniture at candidate position
        temp_furniture = Furniture(
            id="temp",
            x=candidate_x,
            y=candidate_y,
            width=furniture_width,
            height=furniture_height,
            type="temp",
            rotation=0
        )
        
        temp_placed = placed_furniture + [temp_furniture]
        
        # Score traffic flow with temporary furniture
        score, _ = self.score_traffic_flow(temp_placed)
        
        # Return penalty (1.0 - score) so higher penalty = worse
        return 1.0 - score


def example_usage():
    """Example of traffic flow analysis"""
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "doors": [[0, 0, 1, 2]],
        "room_type": "bedroom"
    }
    
    analyzer = TrafficFlowAnalyzer(room_config)
    
    # Simulate some furniture
    from core.furniture import Furniture
    placed = [
        Furniture(id="bed1", x=3, y=2, width=2, height=1.5, type="bed", rotation=0)
    ]
    
    score, issues = analyzer.score_traffic_flow(placed)
    print(f"Traffic flow score: {score:.2f}")
    if issues:
        print("Issues:")
        for issue in issues:
            print(f"  - {issue}")


if __name__ == "__main__":
    example_usage()





