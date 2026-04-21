"""
Single Item Placer - Intelligently places one new item into existing layout.

Phase 4: Finds best position for new item without disrupting existing arrangement.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture, FurnitureStatus, Movability
from generation.sequential_wfc_generator import SequentialWFCGenerator
from evaluation.layout_evaluator import LayoutEvaluator
from generation.furniture_relationships import FurnitureRelationshipGraph
import math


class SingleItemPlacer:
    """Places a single new item into an existing layout"""
    
    def __init__(self, room_config: Dict[str, Any], existing_layout: List[Furniture]):
        """Initialize with room config and existing layout"""
        self.room_config = room_config
        self.existing_layout = existing_layout
        self.evaluator = LayoutEvaluator(room_config)
        self.relationship_graph = FurnitureRelationshipGraph()
    
    def place_item(
        self,
        furniture_type: str,
        furniture_spec: Optional[Dict[str, Any]] = None,
        suggest_shifts: bool = True
    ) -> Tuple[Optional[Furniture], Dict[str, Any]]:
        """
        Place a single new item into existing layout.
        
        Args:
            furniture_type: Type of furniture to place
            furniture_spec: Optional spec (width, height, etc.)
            suggest_shifts: Whether to suggest minimal shifts of existing items
            
        Returns:
            (placed_furniture, metadata)
        """
        # Evaluate current layout
        current_report = self.evaluator.evaluate(self.existing_layout)
        
        # Find best position
        best_position = self._find_best_position(furniture_type, furniture_spec)
        
        if not best_position:
            return None, {
                "error": f"Could not find valid position for {furniture_type}",
                "reason": "No space available or all positions conflict"
            }
        
        x, y, rotation, score, reasons = best_position
        
        # Create furniture at best position
        from core.config_loader import ConfigLoader
        try:
            spec = ConfigLoader.get_furniture_spec(furniture_type)
        except Exception:
            if furniture_spec:
                spec = type('Spec', (), furniture_spec)()
            else:
                return None, {"error": f"Unknown furniture type: {furniture_type}"}
        
        new_furniture = Furniture(
            id=f"{furniture_type}_{len(self.existing_layout)}",
            x=x,
            y=y,
            width=spec.width if hasattr(spec, 'width') else furniture_spec.get('width', 1.0),
            height=spec.height if hasattr(spec, 'height') else furniture_spec.get('height', 1.0),
            type=furniture_type,
            rotation=rotation,
            status=FurnitureStatus.NEW
        )
        
        # Check if existing items should shift
        suggested_shifts = []
        if suggest_shifts:
            suggested_shifts = self._suggest_minimal_shifts(new_furniture)
        
        # Evaluate new layout
        new_layout = self.existing_layout + [new_furniture]
        new_report = self.evaluator.evaluate(new_layout)
        
        metadata = {
            "position": (x, y),
            "rotation": rotation,
            "placement_score": score,
            "reasons": reasons,
            "suggested_shifts": suggested_shifts,
            "current_score": current_report.overall_score,
            "new_score": new_report.overall_score,
            "score_improvement": new_report.overall_score - current_report.overall_score
        }
        
        return new_furniture, metadata
    
    def _find_best_position(
        self,
        furniture_type: str,
        furniture_spec: Optional[Dict[str, Any]]
    ) -> Optional[Tuple[float, float, int, float, List[str]]]:
        """Find best position for new item"""
        from core.config_loader import ConfigLoader
        
        try:
            spec = ConfigLoader.get_furniture_spec(furniture_type)
            width = spec.width
            height = spec.height
        except Exception:
            if furniture_spec:
                width = furniture_spec.get('width', 1.0)
                height = furniture_spec.get('height', 1.0)
            else:
                return None
        
        room_w = self.room_config.get("room_width", 10)
        room_h = self.room_config.get("room_height", 8)
        
        # Generate candidate positions
        candidates = []
        grid_size = 0.5
        
        for x in [i * grid_size for i in range(int(room_w / grid_size))]:
            for y in [i * grid_size for i in range(int(room_h / grid_size))]:
                # Check bounds
                if x + width > room_w or y + height > room_h:
                    continue
                
                # Check overlap with existing furniture
                test_furn = Furniture(
                    id="test",
                    x=x, y=y,
                    width=width, height=height,
                    type=furniture_type,
                    rotation=0
                )
                
                if self._check_overlap_with_existing(test_furn):
                    continue
                
                # Try different rotations
                for rotation in [0, 90, 180, 270]:
                    test_furn.rotation = rotation
                    # Re-check bounds with rotation (simplified - assumes square-ish)
                    if not self._check_overlap_with_existing(test_furn):
                        # Score this position
                        score, reasons = self._score_position(
                            test_furn, furniture_type
                        )
                        candidates.append((x, y, rotation, score, reasons))
        
        if not candidates:
            return None
        
        # Sort by score (highest first)
        candidates.sort(key=lambda c: c[3], reverse=True)
        
        return candidates[0]
    
    def _check_overlap_with_existing(self, furniture: Furniture) -> bool:
        """Check if furniture overlaps with existing items"""
        for existing in self.existing_layout:
            # Skip items being removed
            if existing.status == FurnitureStatus.REMOVING:
                continue
            
            # Check overlap
            if not (
                furniture.x + furniture.width <= existing.x or
                furniture.x >= existing.x + existing.width or
                furniture.y + furniture.height <= existing.y or
                furniture.y >= existing.y + existing.height
            ):
                return True
        
        return False
    
    def _score_position(
        self,
        furniture: Furniture,
        furniture_type: str
    ) -> Tuple[float, List[str]]:
        """Score a candidate position"""
        score = 0.5  # Base score
        reasons = []
        
        # Check relationships to existing furniture
        relationships = self.relationship_graph.get_dependents(furniture_type)
        for rel in relationships:
            # Find related furniture in existing layout
            related_items = [f for f in self.existing_layout if f.type == rel.primary_type]
            if related_items:
                related = related_items[0]
                distance = math.sqrt(
                    (furniture.x + furniture.width/2 - (related.x + related.width/2))**2 +
                    (furniture.y + furniture.height/2 - (related.y + related.height/2))**2
                )
                
                if rel.distance_range[0] <= distance <= rel.distance_range[1]:
                    score += 0.2
                    reasons.append(f"Good relationship with {related.type}")
                else:
                    score -= 0.1
        
        # Check light access
        windows = self.room_config.get("windows", [])
        if windows and furniture_type in ['desk', 'table', 'chair']:
            min_window_dist = self._distance_to_nearest_window(furniture)
            if min_window_dist < 2.0:
                score += 0.15
                reasons.append("Good natural light access")
            elif min_window_dist > 4.0:
                score -= 0.1
                reasons.append("Far from windows")
        
        # Check traffic flow impact
        # Simplified: prefer positions that don't block main paths
        door_pos = self.room_config.get("doors", [[0, 0]])[0]
        door_dist = math.sqrt(
            (furniture.x + furniture.width/2 - door_pos[0])**2 +
            (furniture.y + furniture.height/2 - door_pos[1])**2
        )
        if door_dist < 1.5:
            score -= 0.2
            reasons.append("May block door access")
        
        return max(0.0, min(1.0, score)), reasons
    
    def _distance_to_nearest_window(self, furniture: Furniture) -> float:
        """Calculate distance to nearest window"""
        windows = self.room_config.get("windows", [])
        if not windows:
            return float('inf')
        
        furn_center_x = furniture.x + furniture.width / 2
        furn_center_y = furniture.y + furniture.height / 2
        
        min_dist = float('inf')
        for window in windows:
            if isinstance(window, (list, tuple)) and len(window) >= 2:
                wx = window[0] + (window[2] / 2 if len(window) > 2 else 0.5)
                wy = window[1] + (window[3] / 2 if len(window) > 3 else 0.5)
                
                dist = math.sqrt((furn_center_x - wx)**2 + (furn_center_y - wy)**2)
                min_dist = min(min_dist, dist)
        
        return min_dist
    
    def _suggest_minimal_shifts(
        self,
        new_furniture: Furniture
    ) -> List[Dict[str, Any]]:
        """Suggest minimal shifts of existing items to improve placement"""
        suggestions = []
        
        # Check if shifting nearby items would improve placement
        for existing in self.existing_layout:
            if existing.status == FurnitureStatus.LOCKED:
                continue
            
            # Check if existing item is close to new furniture
            distance = math.sqrt(
                (new_furniture.x + new_furniture.width/2 - (existing.x + existing.width/2))**2 +
                (new_furniture.y + new_furniture.height/2 - (existing.y + existing.height/2))**2
            )
            
            if distance < 2.0:  # Within 2m
                # Suggest small shift
                shift_x = 0.2  # 20cm
                shift_y = 0.2
                
                new_x = existing.x + shift_x
                new_y = existing.y + shift_y
                
                # Check if shift is valid
                if (0 <= new_x <= self.room_config["room_width"] - existing.width and
                    0 <= new_y <= self.room_config["room_height"] - existing.height):
                    suggestions.append({
                        "item_id": existing.id,
                        "item_type": existing.type,
                        "current_position": (existing.x, existing.y),
                        "suggested_position": (new_x, new_y),
                        "shift_distance": math.sqrt(shift_x**2 + shift_y**2),
                        "reason": f"Small shift to improve {new_furniture.type} placement"
                    })
        
        return suggestions


def example_usage():
    """Example of single item placement"""
    from core.furniture import Furniture, FurnitureStatus
    
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "windows": [[2, 7, 2, 1]],
        "doors": [[0, 0, 1, 2]]
    }
    
    existing_layout = [
        Furniture(id="bed_1", type="bed", x=3, y=2, width=2, height=1.5, rotation=0,
                 status=FurnitureStatus.EXISTING),
        Furniture(id="desk_1", type="desk", x=1, y=1, width=1.2, height=0.6, rotation=0,
                 status=FurnitureStatus.EXISTING)
    ]
    
    placer = SingleItemPlacer(room_config, existing_layout)
    
    new_item, metadata = placer.place_item("chair")
    
    if new_item:
        print(f"Placed {new_item.type} at ({new_item.x:.2f}, {new_item.y:.2f})")
        print(f"  Score: {metadata['placement_score']:.2f}")
        print(f"  Reasons: {', '.join(metadata['reasons'])}")
        if metadata['suggested_shifts']:
            print(f"  Suggested shifts: {len(metadata['suggested_shifts'])} items")
    else:
        print(f"Failed to place: {metadata.get('error', 'Unknown error')}")


if __name__ == "__main__":
    example_usage()





