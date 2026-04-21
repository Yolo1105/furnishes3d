"""
Physics Validator - Pure geometric validation of layout hard constraints.
Replaces PyBullet-based validator with geometric checks.
"""
from typing import List, Dict, Any, Tuple, Optional
from dataclasses import dataclass
from core.furniture import Furniture
from core.room import Room
from common.geom_rect import rect_intersects_rect, inflate_rect, distance_rect_to_rect
from evaluation.pathfinder import DynamicPathFinder


@dataclass
class ValidationResult:
    """Result of layout validation"""
    is_valid: bool
    violations: List[str]
    warnings: List[str]


class PhysicsValidator:
    """
    Validates layouts against hard constraints:
    - Bounds: all furniture within room
    - Collisions: no overlaps (with clearance buffer)
    - Door clearance: door area not blocked
    - Walkability: paths exist (door → key zones)
    """
    
    def __init__(self, room_config: Dict[str, Any], clearance_buffer: float = 0.1):
        """
        Initialize validator.
        
        Args:
            room_config: Room configuration dict
            clearance_buffer: Minimum clearance between furniture (meters)
        """
        self.room_config = room_config
        self.clearance_buffer = clearance_buffer
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 8)
        self.doors = room_config.get("doors", [])
        self.windows = room_config.get("windows", [])
        self.path_finder = DynamicPathFinder(room_config)
    
    def validate(self, layout: List[Furniture]) -> ValidationResult:
        """
        Validate a complete layout.
        
        Args:
            layout: List of placed furniture
        
        Returns:
            ValidationResult with validity status and violations
        """
        violations = []
        warnings = []
        
        # 1. Validate bounds
        bounds_valid, bounds_violations = self.validate_bounds(layout)
        violations.extend(bounds_violations)
        
        # 2. Validate collisions
        collisions_valid, collision_violations = self.validate_collisions(layout)
        violations.extend(collision_violations)
        
        # 3. Validate door clearance
        door_valid, door_violations = self.validate_door_clearance(layout)
        violations.extend(door_violations)
        
        # 4. Validate walkability (only if other checks pass)
        if bounds_valid and collisions_valid:
            walkable_valid, walkable_violations, walkable_warnings = self.validate_walkability(layout)
            violations.extend(walkable_violations)
            warnings.extend(walkable_warnings)
        else:
            # Skip walkability if basic constraints fail
            warnings.append("Skipping walkability check due to bounds/collision violations")
        
        is_valid = len(violations) == 0
        
        return ValidationResult(
            is_valid=is_valid,
            violations=violations,
            warnings=warnings
        )
    
    def validate_bounds(self, layout: List[Furniture]) -> Tuple[bool, List[str]]:
        """
        Check all furniture is within room bounds.
        
        Returns:
            (is_valid, list of violation messages)
        """
        violations = []
        
        for item in layout:
            # Check if furniture extends beyond room boundaries
            if item.x < 0:
                violations.append(f"{item.id} ({item.type}) extends beyond left wall (x={item.x:.2f})")
            if item.y < 0:
                violations.append(f"{item.id} ({item.type}) extends beyond bottom wall (y={item.y:.2f})")
            if item.x + item.width > self.room_w:
                violations.append(f"{item.id} ({item.type}) extends beyond right wall (x={item.x + item.width:.2f} > {self.room_w})")
            if item.y + item.height > self.room_h:
                violations.append(f"{item.id} ({item.type}) extends beyond top wall (y={item.y + item.height:.2f} > {self.room_h})")
        
        return len(violations) == 0, violations
    
    def validate_collisions(self, layout: List[Furniture]) -> Tuple[bool, List[str]]:
        """
        Check for furniture overlaps (with clearance buffer).
        
        Returns:
            (is_valid, list of violation messages)
        """
        violations = []
        
        for i, item1 in enumerate(layout):
            for item2 in layout[i+1:]:
                # Get rectangles with clearance buffer
                rect1 = (item1.x - self.clearance_buffer, 
                        item1.y - self.clearance_buffer,
                        item1.width + 2 * self.clearance_buffer,
                        item1.height + 2 * self.clearance_buffer)
                rect2 = (item2.x - self.clearance_buffer,
                        item2.y - self.clearance_buffer,
                        item2.width + 2 * self.clearance_buffer,
                        item2.height + 2 * self.clearance_buffer)
                
                if rect_intersects_rect(rect1, rect2):
                    violations.append(
                        f"Collision between {item1.id} ({item1.type}) and {item2.id} ({item2.type}) "
                        f"(clearance buffer: {self.clearance_buffer}m)"
                    )
        
        return len(violations) == 0, violations
    
    def validate_door_clearance(self, layout: List[Furniture]) -> Tuple[bool, List[str]]:
        """
        Check that door areas are not blocked by furniture.
        Uses a clearance zone around doors (typically 1m for door swing).
        
        Returns:
            (is_valid, list of violation messages)
        """
        violations = []
        door_clearance = 1.0  # Standard door swing clearance
        
        for door in self.doors:
            if not isinstance(door, (list, tuple)) or len(door) < 4:
                continue
            
            door_rect = tuple(door[:4])
            # Inflate door rectangle to account for swing clearance
            door_zone = inflate_rect(door_rect, door_clearance)
            
            for item in layout:
                item_rect = (item.x, item.y, item.width, item.height)
                
                if rect_intersects_rect(item_rect, door_zone):
                    violations.append(
                        f"{item.id} ({item.type}) blocks door at ({door[0]:.2f}, {door[1]:.2f}) "
                        f"(clearance zone: {door_clearance}m)"
                    )
        
        return len(violations) == 0, violations
    
    def validate_walkability(self, layout: List[Furniture]) -> Tuple[bool, List[str], List[str]]:
        """
        Check that key paths are walkable (door → key zones).
        
        Returns:
            (is_valid, violations, warnings)
        """
        violations = []
        warnings = []
        
        if not self.doors:
            warnings.append("No doors defined, skipping walkability check")
            return True, violations, warnings
        
        # Update pathfinder with current layout
        self.path_finder.update_layout(layout)
        
        # Check door to room center
        room_center = (self.room_w / 2, self.room_h / 2)
        
        for door in self.doors:
            if isinstance(door, (list, tuple)) and len(door) >= 4:
                door_center = (door[0] + door[2] / 2, door[1] + door[3] / 2)
            elif isinstance(door, (list, tuple)) and len(door) == 2:
                door_center = (door[0], door[1])
            else:
                continue
            
            # Check path from door to room center
            path_exists = self.path_finder.find_path(door_center, room_center)
            if not path_exists:
                violations.append(
                    f"No walkable path from door at ({door_center[0]:.2f}, {door_center[1]:.2f}) "
                    f"to room center"
                )
            
            # Check paths to key furniture (beds, desks)
            key_furniture = [f for f in layout if f.type in ['bed', 'desk']]
            for key_item in key_furniture:
                key_center = (key_item.x + key_item.width / 2, 
                            key_item.y + key_item.height / 2)
                path_exists = self.path_finder.find_path(door_center, key_center)
                if not path_exists:
                    warnings.append(
                        f"No walkable path from door to {key_item.id} ({key_item.type})"
                    )
        
        return len(violations) == 0, violations, warnings
    
    def validate_item(self, item: Furniture, existing_layout: List[Furniture]) -> Tuple[bool, List[str]]:
        """
        Validate a single item against existing layout (for incremental validation).
        
        Args:
            item: Furniture item to validate
            existing_layout: Already placed furniture
        
        Returns:
            (is_valid, list of violation messages)
        """
        violations = []
        
        # Check bounds
        if item.x < 0 or item.y < 0 or item.x + item.width > self.room_w or item.y + item.height > self.room_h:
            violations.append(f"{item.id} ({item.type}) out of bounds")
            return False, violations
        
        # Check collisions
        for existing in existing_layout:
            rect1 = (item.x - self.clearance_buffer,
                    item.y - self.clearance_buffer,
                    item.width + 2 * self.clearance_buffer,
                    item.height + 2 * self.clearance_buffer)
            rect2 = (existing.x - self.clearance_buffer,
                    existing.y - self.clearance_buffer,
                    existing.width + 2 * self.clearance_buffer,
                    existing.height + 2 * self.clearance_buffer)
            
            if rect_intersects_rect(rect1, rect2):
                violations.append(f"{item.id} ({item.type}) collides with {existing.id} ({existing.type})")
        
        # Check door clearance
        door_clearance = 1.0
        for door in self.doors:
            if isinstance(door, (list, tuple)) and len(door) >= 4:
                door_zone = inflate_rect(tuple(door[:4]), door_clearance)
                item_rect = (item.x, item.y, item.width, item.height)
                if rect_intersects_rect(item_rect, door_zone):
                    violations.append(f"{item.id} ({item.type}) blocks door")
        
        return len(violations) == 0, violations


# Backward compatibility: keep old function signature but use new validator
def validate_stability(furniture_list, render=False):
    """
    Legacy function for backward compatibility.
    Now uses geometric validation instead of PyBullet.
    """
    # Try to get room config from first item or use defaults
    room_config = {
        "room_width": 10,
        "room_height": 8,
        "doors": [],
        "windows": []
    }
    
    # If furniture has room_config attribute, use it
    if furniture_list and hasattr(furniture_list[0], 'room_config'):
        room_config = furniture_list[0].room_config
    elif hasattr(furniture_list, 'room_config'):
        room_config = furniture_list.room_config
    
    validator = PhysicsValidator(room_config)
    result = validator.validate(furniture_list)
    
    return result.is_valid
