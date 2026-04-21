"""
Layout Polisher - Post-generation optimization that improves layouts.
Implements "designer pass" with nudge, rotate, slide, swap, and alignment moves.
"""
import copy
import random
import math
from typing import List, Dict, Any, Optional, Tuple
from core.furniture import Furniture
from core import constants
from evaluation.layout_quality import LayoutQualityScorer, QualityResult
from evaluation.physics_validator import PhysicsValidator


class LayoutPolisher:
    """
    Polishes layouts using local search moves.
    Operates on one furniture item at a time, keeping hard validity.
    """
    
    def __init__(
        self,
        room_config: Dict[str, Any],
        quality_scorer: Optional[LayoutQualityScorer] = None,
        max_iterations: int = 50,
        no_improvement_limit: int = 10
    ):
        """
        Initialize polisher.
        
        Args:
            room_config: Room configuration
            quality_scorer: Quality scorer (created if not provided)
            max_iterations: Maximum iterations
            no_improvement_limit: Stop after this many iterations without improvement
        """
        self.room_config = room_config
        self.quality_scorer = quality_scorer or LayoutQualityScorer(room_config)
        self.physics_validator = PhysicsValidator(room_config)
        self.max_iterations = max_iterations
        self.no_improvement_limit = no_improvement_limit
        self.grid_meters = constants.GRID_METERS
    
    def polish(
        self,
        layout: List[Furniture],
        verbose: bool = False
    ) -> Tuple[List[Furniture], float]:
        """
        Polish a layout using hill climbing.
        
        Args:
            layout: Layout to polish
            verbose: Print progress
        
        Returns:
            (polished_layout, improvement_score)
        """
        current_layout = copy.deepcopy(layout)
        current_result = self.quality_scorer.evaluate(current_layout)
        current_score = current_result.total_score
        
        if verbose:
            print(f"  [Polish] Initial score: {current_score:.3f}")
        
        no_improvement_count = 0
        
        for iteration in range(self.max_iterations):
            best_move = None
            best_score = current_score
            best_layout = None
            
            # Try all moves on all items
            for item_idx, item in enumerate(current_layout):
                moves = self._generate_moves(item, current_layout, item_idx)
                
                for move in moves:
                    # Apply move
                    test_layout = self._apply_move(current_layout, item_idx, move)
                    
                    # Validate
                    validation_result = self.physics_validator.validate_item(
                        test_layout[item_idx],
                        [f for i, f in enumerate(test_layout) if i != item_idx]
                    )
                    
                    if not validation_result[0]:
                        continue  # Invalid move
                    
                    # Score
                    test_result = self.quality_scorer.evaluate(test_layout)
                    test_score = test_result.total_score
                    
                    if test_score > best_score:
                        best_score = test_score
                        best_move = (item_idx, move)
                        best_layout = test_layout
            
            # Apply best move if it improves
            if best_layout is not None and best_score > current_score:
                current_layout = best_layout
                current_score = best_score
                no_improvement_count = 0
                
                if verbose:
                    print(f"  [Polish] Iteration {iteration + 1}: Score improved to {best_score:.3f}")
            else:
                no_improvement_count += 1
                if no_improvement_count >= self.no_improvement_limit:
                    if verbose:
                        print(f"  [Polish] Stopping after {iteration + 1} iterations (no improvement)")
                    break
        
        improvement = current_score - self.quality_scorer.evaluate(layout).total_score
        
        if verbose:
            print(f"  [Polish] Final score: {current_score:.3f} (improvement: {improvement:+.3f})")
        
        return current_layout, improvement
    
    def _generate_moves(
        self,
        item: Furniture,
        layout: List[Furniture],
        item_idx: int
    ) -> List[Dict[str, Any]]:
        """Generate all possible moves for an item"""
        moves = []
        
        # Nudge moves: ±GRID_METERS in x or y
        for dx, dy in [(self.grid_meters, 0), (-self.grid_meters, 0),
                       (0, self.grid_meters), (0, -self.grid_meters)]:
            moves.append({"type": "nudge", "dx": dx, "dy": dy})
        
        # Rotate: 90° if allowed
        if hasattr(item, 'rotation') or True:  # Assume rotation is allowed
            moves.append({"type": "rotate", "angle": 90})
        
        # Slide along wall: if must-touch-wall, slide parallel to wall
        if self._touches_wall(item):
            moves.extend(self._generate_wall_slide_moves(item))
        
        # Micro-alignment: snap edges to common x/y lines (within 0.1m)
        moves.extend(self._generate_alignment_moves(item, layout))
        
        return moves
    
    def _touches_wall(self, item: Furniture) -> bool:
        """Check if item touches a wall"""
        room_w = self.room_config.get("room_width", 10)
        room_h = self.room_config.get("room_height", 8)
        threshold = 0.1
        
        return (item.x < threshold or
                item.y < threshold or
                item.x + item.width > room_w - threshold or
                item.y + item.height > room_h - threshold)
    
    def _generate_wall_slide_moves(self, item: Furniture) -> List[Dict[str, Any]]:
        """Generate slide-along-wall moves"""
        moves = []
        room_w = self.room_config.get("room_width", 10)
        room_h = self.room_config.get("room_height", 8)
        
        # Slide along left/right wall (move in y)
        if item.x < 0.1 or item.x + item.width > room_w - 0.1:
            moves.append({"type": "slide", "axis": "y", "direction": 1, "distance": self.grid_meters})
            moves.append({"type": "slide", "axis": "y", "direction": -1, "distance": self.grid_meters})
        
        # Slide along top/bottom wall (move in x)
        if item.y < 0.1 or item.y + item.height > room_h - 0.1:
            moves.append({"type": "slide", "axis": "x", "direction": 1, "distance": self.grid_meters})
            moves.append({"type": "slide", "axis": "x", "direction": -1, "distance": self.grid_meters})
        
        return moves
    
    def _generate_alignment_moves(self, item: Furniture, layout: List[Furniture]) -> List[Dict[str, Any]]:
        """Generate micro-alignment moves to snap to common lines"""
        moves = []
        threshold = 0.1
        
        # Collect common x and y coordinates from other items
        x_coords = [f.x for f in layout if f.id != item.id]
        y_coords = [f.y for f in layout if f.id != item.id]
        
        # Try aligning item edges to common coordinates
        for x in x_coords:
            if abs(item.x - x) < threshold:
                moves.append({"type": "align", "axis": "x", "target": x})
            if abs((item.x + item.width) - (x + (layout[0].width if layout else 1.0))) < threshold:
                # Align right edge
                target_x = x + (layout[0].width if layout else 1.0) - item.width
                moves.append({"type": "align", "axis": "x", "target": target_x})
        
        for y in y_coords:
            if abs(item.y - y) < threshold:
                moves.append({"type": "align", "axis": "y", "target": y})
            if abs((item.y + item.height) - (y + (layout[0].height if layout else 1.0))) < threshold:
                # Align top edge
                target_y = y + (layout[0].height if layout else 1.0) - item.height
                moves.append({"type": "align", "axis": "y", "target": target_y})
        
        return moves
    
    def _apply_move(
        self,
        layout: List[Furniture],
        item_idx: int,
        move: Dict[str, Any]
    ) -> List[Furniture]:
        """Apply a move to create a new layout"""
        new_layout = copy.deepcopy(layout)
        item = new_layout[item_idx]
        
        move_type = move["type"]
        
        if move_type == "nudge":
            item.x += move["dx"]
            item.y += move["dy"]
        
        elif move_type == "rotate":
            # Rotate 90 degrees (swap width/height)
            item.width, item.height = item.height, item.width
            if hasattr(item, 'rotation'):
                item.rotation = (item.rotation + 90) % 360
        
        elif move_type == "slide":
            axis = move["axis"]
            direction = move["direction"]
            distance = move["distance"]
            
            if axis == "x":
                item.x += direction * distance
            else:
                item.y += direction * distance
        
        elif move_type == "align":
            axis = move["axis"]
            target = move["target"]
            
            if axis == "x":
                item.x = target
            else:
                item.y = target
        
        # Ensure item stays in bounds
        room_w = self.room_config.get("room_width", 10)
        room_h = self.room_config.get("room_height", 8)
        item.x = max(0, min(item.x, room_w - item.width))
        item.y = max(0, min(item.y, room_h - item.height))
        
        return new_layout

