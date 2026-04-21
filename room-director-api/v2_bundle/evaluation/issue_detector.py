"""
Issue Detector - Detects specific layout problems.

Phase 2: Identifies and ranks issues by severity and fix effort.
"""

from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass
from core.furniture import Furniture
from enum import Enum
import math


class IssueSeverity(Enum):
    """Severity levels for detected issues"""
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"


class FixEffort(Enum):
    """Effort required to fix an issue"""
    TRIVIAL = "trivial"
    EASY = "easy"
    MODERATE = "moderate"
    HARD = "hard"


@dataclass
class DetectedIssue:
    """A detected layout issue"""
    issue_type: str
    severity: IssueSeverity
    fix_effort: FixEffort
    description: str
    affected_items: List[str]  # Furniture IDs
    location: Optional[Tuple[float, float]] = None
    suggestion: Optional[str] = None


class IssueDetector:
    """Detects specific layout problems"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize with room configuration"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 8)
        self.doors = room_config.get("doors", [])
        self.windows = room_config.get("windows", [])
    
    def detect_all_issues(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """
        Detect all issues in the layout.
        
        Returns:
            List of detected issues, sorted by severity
        """
        issues = []
        
        issues.extend(self.detect_blocked_doors(furniture_list))
        issues.extend(self.detect_blocked_walkways(furniture_list))
        issues.extend(self.detect_low_light_areas(furniture_list))
        issues.extend(self.detect_missing_clearances(furniture_list))
        issues.extend(self.detect_poor_relationships(furniture_list))
        issues.extend(self.detect_aesthetic_issues(furniture_list))
        issues.extend(self.detect_blocked_features(furniture_list))
        
        # Sort by severity
        severity_order = {IssueSeverity.HIGH: 0, IssueSeverity.MEDIUM: 1, IssueSeverity.LOW: 2}
        issues.sort(key=lambda x: (severity_order[x.severity], x.fix_effort.value))
        
        return issues
    
    def detect_blocked_doors(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect furniture blocking doors"""
        issues = []
        
        for door in self.doors:
            if isinstance(door, (list, tuple)) and len(door) >= 2:
                door_x, door_y = door[0], door[1]
                door_w = door[2] if len(door) > 2 else 1.0
                door_h = door[3] if len(door) > 3 else 2.0
                
                for furn in furniture_list:
                    # Check if furniture overlaps with door zone
                    if not (
                        furn.x + furn.width <= door_x or
                        furn.x >= door_x + door_w or
                        furn.y + furn.height <= door_y or
                        furn.y >= door_y + door_h
                    ):
                        issues.append(DetectedIssue(
                            issue_type="blocked_door",
                            severity=IssueSeverity.HIGH,
                            fix_effort=FixEffort.MODERATE,
                            description=f"{furn.id} ({furn.type}) blocks door",
                            affected_items=[furn.id],
                            location=(furn.x, furn.y),
                            suggestion=f"Move {furn.type} away from door area"
                        ))
        
        return issues
    
    def detect_blocked_walkways(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect narrow or blocked walkways"""
        issues = []
        min_passage_width = 0.6  # Minimum comfortable passage
        
        for i, f1 in enumerate(furniture_list):
            for f2 in furniture_list[i+1:]:
                gap = self._calculate_gap(f1, f2)
                if 0 < gap < min_passage_width:
                    issues.append(DetectedIssue(
                        issue_type="narrow_passage",
                        severity=IssueSeverity.MEDIUM,
                        fix_effort=FixEffort.EASY,
                        description=f"Narrow passage ({gap:.2f}m) between {f1.id} and {f2.id}",
                        affected_items=[f1.id, f2.id],
                        location=((f1.x + f2.x) / 2, (f1.y + f2.y) / 2),
                        suggestion=f"Increase spacing between {f1.type} and {f2.type}"
                    ))
        
        return issues
    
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
        
        if h_gap > 0 and v_gap > 0:
            return min(h_gap, v_gap)
        elif h_gap > 0:
            return h_gap
        elif v_gap > 0:
            return v_gap
        else:
            return 0
    
    def detect_low_light_areas(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect furniture in low-light areas"""
        issues = []
        light_loving = ['desk', 'table', 'chair', 'reading_chair', 'armchair']
        far_threshold = 3.0  # meters
        
        for furn in furniture_list:
            if furn.type in light_loving:
                min_window_dist = self._distance_to_nearest_window(furn)
                if min_window_dist > far_threshold:
                    issues.append(DetectedIssue(
                        issue_type="low_light",
                        severity=IssueSeverity.MEDIUM,
                        fix_effort=FixEffort.MODERATE,
                        description=f"{furn.id} ({furn.type}) is in low-light area ({min_window_dist:.1f}m from window)",
                        affected_items=[furn.id],
                        location=(furn.x, furn.y),
                        suggestion=f"Move {furn.type} closer to window for better natural light"
                    ))
        
        return issues
    
    def _distance_to_nearest_window(self, furniture: Furniture) -> float:
        """Calculate distance to nearest window"""
        if not self.windows:
            return float('inf')
        
        furn_center_x = furniture.x + furniture.width / 2
        furn_center_y = furniture.y + furniture.height / 2
        
        min_dist = float('inf')
        for window in self.windows:
            if isinstance(window, (list, tuple)) and len(window) >= 2:
                wx = window[0] + (window[2] / 2 if len(window) > 2 else 0.5)
                wy = window[1] + (window[3] / 2 if len(window) > 3 else 0.5)
                
                dist = math.sqrt((furn_center_x - wx)**2 + (furn_center_y - wy)**2)
                min_dist = min(min_dist, dist)
        
        return min_dist
    
    def detect_missing_clearances(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect missing clearances (door swings, chair pullback)"""
        issues = []
        
        # Check wardrobe door clearance
        wardrobes = [f for f in furniture_list if f.type == 'wardrobe']
        for wardrobe in wardrobes:
            # Check front clearance (60cm for door swing)
            front_clearance = self._check_front_clearance(wardrobe, furniture_list, 0.6)
            if front_clearance < 0.6:
                issues.append(DetectedIssue(
                    issue_type="missing_clearance",
                    severity=IssueSeverity.HIGH,
                    fix_effort=FixEffort.MODERATE,
                    description=f"Wardrobe {wardrobe.id} lacks door swing clearance ({front_clearance:.2f}m)",
                    affected_items=[wardrobe.id],
                    location=(wardrobe.x, wardrobe.y),
                    suggestion="Ensure 60cm clearance in front of wardrobe for door opening"
                ))
        
        # Check desk chair pullback clearance
        desks = [f for f in furniture_list if f.type == 'desk']
        for desk in desks:
            back_clearance = self._check_back_clearance(desk, furniture_list, 0.8)
            if back_clearance < 0.8:
                issues.append(DetectedIssue(
                    issue_type="missing_clearance",
                    severity=IssueSeverity.MEDIUM,
                    fix_effort=FixEffort.EASY,
                    description=f"Desk {desk.id} lacks chair pullback clearance ({back_clearance:.2f}m)",
                    affected_items=[desk.id],
                    location=(desk.x, desk.y),
                    suggestion="Ensure 80cm clearance behind desk for chair pullback"
                ))
        
        return issues
    
    def _check_front_clearance(self, furniture: Furniture, furniture_list: List[Furniture], required: float) -> float:
        """Check front clearance for furniture"""
        # Determine front based on rotation
        if furniture.rotation == 0:  # Facing up
            front_y = furniture.y + furniture.height
            available = self.room_h - front_y
        elif furniture.rotation == 90:  # Facing right
            front_x = furniture.x + furniture.width
            available = self.room_w - front_x
        elif furniture.rotation == 180:  # Facing down
            available = furniture.y
        else:  # 270, facing left
            available = furniture.x
        
        # Check if other furniture blocks
        blocking = False
        for other in furniture_list:
            if other.id == furniture.id:
                continue
            # Simple check - could be more sophisticated
            if self._blocks_clearance(furniture, other, "front"):
                blocking = True
                break
        
        return available if not blocking else 0.0
    
    def _check_back_clearance(self, furniture: Furniture, furniture_list: List[Furniture], required: float) -> float:
        """Check back clearance for furniture"""
        # Similar to front but opposite direction
        if furniture.rotation == 0:  # Facing up, back is down
            available = furniture.y
        elif furniture.rotation == 90:  # Facing right, back is left
            available = furniture.x
        elif furniture.rotation == 180:  # Facing down, back is up
            back_y = furniture.y + furniture.height
            available = self.room_h - back_y
        else:  # 270, facing left, back is right
            back_x = furniture.x + furniture.width
            available = self.room_w - back_x
        
        return available
    
    def _blocks_clearance(self, furniture: Furniture, other: Furniture, side: str) -> bool:
        """Check if other furniture blocks clearance on specified side"""
        # Simplified check - could be more precise
        return not (
            furniture.x + furniture.width <= other.x or
            furniture.x >= other.x + other.width or
            furniture.y + furniture.height <= other.y or
            furniture.y >= other.y + other.height
        )
    
    def detect_poor_relationships(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect poor furniture relationships"""
        issues = []
        
        # Check desk + chair
        desks = [f for f in furniture_list if f.type == 'desk']
        chairs = [f for f in furniture_list if f.type == 'chair']
        
        for desk in desks:
            if chairs:
                min_dist = min(
                    math.sqrt((desk.x + desk.width/2 - (c.x + c.width/2))**2 +
                             (desk.y + desk.height/2 - (c.y + c.height/2))**2)
                    for c in chairs
                )
                if min_dist > 1.0:
                    issues.append(DetectedIssue(
                        issue_type="poor_relationship",
                        severity=IssueSeverity.MEDIUM,
                        fix_effort=FixEffort.EASY,
                        description=f"Desk {desk.id} has no nearby chair (nearest: {min_dist:.1f}m)",
                        affected_items=[desk.id],
                        location=(desk.x, desk.y),
                        suggestion="Place chair within 1m of desk"
                    ))
        
        return issues
    
    def detect_aesthetic_issues(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect aesthetic issues (asymmetry, imbalance)"""
        issues = []
        
        # Check nightstand symmetry
        nightstands = [f for f in furniture_list if f.type == 'nightstand']
        beds = [f for f in furniture_list if f.type == 'bed']
        
        if len(nightstands) == 2 and beds:
            bed = beds[0]
            ns1, ns2 = nightstands[0], nightstands[1]
            
            bed_center_x = bed.x + bed.width / 2
            dist1 = abs((ns1.x + ns1.width/2) - bed_center_x)
            dist2 = abs((ns2.x + ns2.width/2) - bed_center_x)
            
            if abs(dist1 - dist2) > 0.3:
                issues.append(DetectedIssue(
                    issue_type="asymmetry",
                    severity=IssueSeverity.LOW,
                    fix_effort=FixEffort.EASY,
                    description=f"Nightstands are not symmetric around bed (difference: {abs(dist1-dist2):.2f}m)",
                    affected_items=[ns1.id, ns2.id, bed.id],
                    location=(bed.x, bed.y),
                    suggestion="Align nightstands symmetrically around bed"
                ))
        
        return issues
    
    def detect_blocked_features(self, furniture_list: List[Furniture]) -> List[DetectedIssue]:
        """Detect blocked room features (vents, switches)"""
        issues = []
        
        room_features = self.room_config.get("room_features", {})
        vents = room_features.get("vents", [])
        switches = room_features.get("switches", [])
        
        # Check vents
        for vent in vents:
            if isinstance(vent, (list, tuple)) and len(vent) >= 2:
                vx, vy = vent[0], vent[1]
                vw = vent[2] if len(vent) > 2 else 0.3
                vh = vent[3] if len(vent) > 3 else 0.1
                
                for furn in furniture_list:
                    if not (
                        furn.x + furn.width <= vx or
                        furn.x >= vx + vw or
                        furn.y + furn.height <= vy or
                        furn.y >= vy + vh
                    ):
                        issues.append(DetectedIssue(
                            issue_type="blocked_feature",
                            severity=IssueSeverity.HIGH,
                            fix_effort=FixEffort.MODERATE,
                            description=f"{furn.id} ({furn.type}) blocks vent",
                            affected_items=[furn.id],
                            location=(vx, vy),
                            suggestion="Move furniture away from vent to allow airflow"
                        ))
        
        # Check switches
        for switch in switches:
            if isinstance(switch, (list, tuple)) and len(switch) >= 2:
                sx, sy = switch[0], switch[1]
                
                for furn in furniture_list:
                    if (furn.x <= sx <= furn.x + furn.width and
                       furn.y <= sy <= furn.y + furn.height):
                        issues.append(DetectedIssue(
                            issue_type="blocked_feature",
                            severity=IssueSeverity.HIGH,
                            fix_effort=FixEffort.EASY,
                            description=f"{furn.id} ({furn.type}) blocks light switch",
                            affected_items=[furn.id],
                            location=(sx, sy),
                            suggestion="Move furniture to keep switch accessible"
                        ))
        
        return issues


def example_usage():
    """Example of issue detection"""
    from core.furniture import Furniture
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "doors": [[0, 0, 1, 2]],
        "windows": [[2, 7, 2, 1]],
        "room_features": {
            "vents": [[5, 0, 0.3, 0.1]]
        }
    }
    
    detector = IssueDetector(room_config)
    
    furniture_list = [
        Furniture(id="bed_1", type="bed", x=0.5, y=0, width=2, height=1.5, rotation=0),  # Blocks door
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0),  # Far from window
        Furniture(id="wardrobe_1", type="wardrobe", x=5, y=0, width=1, height=2, rotation=0)  # Blocks vent
    ]
    
    issues = detector.detect_all_issues(furniture_list)
    
    print(f"Detected {len(issues)} issues:")
    for issue in issues:
        print(f"  [{issue.severity.value.upper()}] {issue.description}")
        if issue.suggestion:
            print(f"    Suggestion: {issue.suggestion}")


if __name__ == "__main__":
    example_usage()





