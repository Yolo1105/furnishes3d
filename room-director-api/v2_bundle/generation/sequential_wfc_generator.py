import os
import random
import math
import json
import logging
from datetime import datetime
from collections import deque
from typing import List, Dict, Any, Optional, Tuple
from collections import deque
import numpy as np
import imageio
import glob
from matplotlib import pyplot as plt
from matplotlib import animation
import matplotlib.patches as patches
import cv2
from PIL import Image

from core.furniture import Furniture
from generation.wfc_generator import generate_candidate_positions, penalize_candidates
from visualization.layout_plot import plot_layout
from core.config_loader import ConfigLoader
from core.layout_state import encode_fallback_state, force_place_furniture
from generation.wfc_generator import generate_candidate_positions_with_rotation, entropy_sort_candidates
from generation.wfc_core import WFCGrid
from generation.tileset_rules import TILE_ADJACENCY_RULES
from generation.base_generator import BaseGenerator
from generation.zone_wfc import ZoneWFC
from generation.propagate_utils import gaussian_propagate, entropy
from core import constants
from core.config_loader import ConfigLoader
from generation.furniture_relationships import FurnitureRelationshipGraph
from generation.usage_zones import UsageZoneManager, AccessSide
from core.geometry_utils import distance_to_rectangle_from_rect, rectangle_center
import yaml

with open("configs/furniture_plan.yaml", "r", encoding="utf-8") as f:
    raw_data = yaml.safe_load(f)

# ✅ 通用处理：支持两种格式（推荐dict）
if isinstance(raw_data, dict) and "furniture_list" in raw_data:
    furniture_plan = raw_data["furniture_list"]
elif isinstance(raw_data, list):
    furniture_plan = raw_data
else:
    raise ValueError("furniture_plan.yaml must contain a list or a dict with 'furniture_list' key.")

def save_grid_to_txt(grid_str: str, path: str):
    """将打印的格子图字符串保存为 .txt 文件"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(grid_str)
class SequentialWFCGenerator(BaseGenerator):
    def __init__(self,
                 room_config,
                 generation_plan,
                 max_attempts_per_furniture=10,
                 max_backtrack_attempts=3,
                 backtrack_window=2,
                 use_wfc_core=False,
                 ppo_agent=None,
                 modification_scope=None,
                 use_beam_search=False,
                 beam_width=5):
        super().__init__()
        self.room_config = room_config
        self.generation_plan = generation_plan
        self.ppo_agent = ppo_agent

        self.max_attempts_per_furniture = max_attempts_per_furniture
        self.max_backtrack_attempts = max_backtrack_attempts
        self.backtrack_window = backtrack_window

        self.placed_furniture: List[Furniture] = []
        self.attempt_log: List[Dict[str, Any]] = []
        self.failures: List[Dict[str, Any]] = []

        self.success = False
        self.used_fallback = False
        self.backtrack_attempts_remaining = max_backtrack_attempts
        self.fail_counter = 0
        self.fail_threshold = 50
        self.backtrack_history: List[Dict[str, Any]] = []
        
        # Phase 3.3: Beam search parameters
        self.beam_width = beam_width  # Keep top K partial layouts
        self.use_beam_search = use_beam_search  # Enable beam search mode

        # Use standardized grid resolution
        self.grid_size = constants.GRID_METERS
        self.meters2pix = 1.0 / self.grid_size
        # 可调权重 / 温度
        self._w_rule = 1.0
        self._w_prob = 0.5
        self._tau    = 0.5

        # 🆕 Generate a stable attempt ID (e.g., 0520_1613)
        now = datetime.now()
        self.attempt_id = f"{now.strftime('%m%d_%H%M')}"

        # Phase 1: Initialize furniture relationship graph
        self.relationship_graph = FurnitureRelationshipGraph()
        
        # Phase 2: Initialize usage zone manager
        self.usage_zone_manager = UsageZoneManager()
        
        # Phase 3: Initialize focal point detector and orientation scorer
        from generation.focal_point_detector import FocalPointDetector
        from generation.orientation_scorer import OrientationScorer
        self.focal_point_detector = FocalPointDetector(room_config)
        self.orientation_scorer = OrientationScorer(self.focal_point_detector)
        
        # Phase 4: Initialize traffic flow analyzer
        from generation.traffic_flow import TrafficFlowAnalyzer
        self.traffic_flow_analyzer = TrafficFlowAnalyzer(room_config)
        
        # Phase 5: Initialize light model
        from generation.light_model import LightModel
        self.light_model = LightModel(room_config)
        
        # Phase 6: Initialize aesthetic scorer
        from generation.aesthetic_scorer import AestheticScorer
        self.aesthetic_scorer = AestheticScorer(room_config)
        
        # Phase 7: Initialize layout archetype manager
        from generation.layout_archetypes import LayoutArchetypeManager
        self.archetype_manager = LayoutArchetypeManager()
        
        # Phase 8: Initialize feature constraint manager
        from generation.feature_constraints import FeatureConstraintManager
        self.feature_manager = FeatureConstraintManager(room_config)
        
        # Phase 9: Initialize reasoning tracker
        from generation.reasoning_trace import ReasoningTracker
        self.reasoning_tracker = ReasoningTracker()

        # Initialize logger
        self.init_logger()

    def init_logger(self):
        """Initialize logging with timestamped file in logs directory"""
        log_dir = "logs"
        os.makedirs(log_dir, exist_ok=True)

        log_filename = f"layout_{self.attempt_id}.log"
        log_path = os.path.join(log_dir, log_filename)

        logging.basicConfig(
            filename=log_path,
            filemode='w',
            format='%(asctime)s | %(message)s',
            datefmt='%H:%M:%S',
            level=logging.INFO
        )

        self.logger = logging.getLogger("LayoutLogger")
        self.log(f"✅ Logging initialized: {log_path}")

    def log(self, msg):
        print(msg)
        if hasattr(self, 'logger'):
            self.logger.info(msg)

    def run_true_wfc(self):
        grid = WFCGrid(self.room_config["room_width"], self.room_config["room_height"], valid_types=["sofa", "tv", "desk"])

        while True:
            tile = grid.get_least_entropy_tile()
            if tile is None:
                break  # 所有 tile 都 collapse 完了

            chosen = tile.collapse()
            grid.propagate(tile.x, tile.y, TILE_ADJACENCY_RULES)

            # 你可以在这里将 tile → Furniture，然后 append 到 self.placed_furniture
            furn = Furniture(
                id=f"{chosen}_{tile.x}_{tile.y}",
                x=tile.x,
                y=tile.y,
                width=1.0,  # 后续可以通过家具 spec 获取真实大小
                height=1.0,
                type=chosen,
                rotation=0
            )
            self.placed_furniture.append(furn)

        self._success = True

    @property
    def success(self):
        return self._success

    @success.setter
    def success(self, value):
        self._success = value

    @property
    def used_fallback(self):
        return self._used_fallback

    @used_fallback.setter
    def used_fallback(self, value):
        self._used_fallback = value

    def check_overlap(self, new_furn, placed, clearance: float = 0.0, respect_locked: bool = True):
        """
        Check if new_furn overlaps with placed furniture.
        
        Phase 9: Added clearance buffer support for door swings and walking space.
        Phase 1: Respect LOCKED items as hard constraints.
        
        Args:
            new_furn: Furniture to check
            placed: List of already placed furniture
            clearance: Additional clearance buffer in meters
            respect_locked: If True, LOCKED items are hard constraints (cannot overlap)
        """
        from core.furniture import FurnitureStatus
        
        for furn in placed:
            # Phase 1: LOCKED items are hard constraints
            if respect_locked and furn.status == FurnitureStatus.LOCKED:
                # Hard constraint: cannot overlap with locked items at all
                if not (
                    (new_furn.x + new_furn.width) <= furn.x or
                    new_furn.x >= (furn.x + furn.width) or
                    (new_furn.y + new_furn.height) <= furn.y or
                    new_furn.y >= (furn.y + furn.height)
                ):
                    return furn
            
            # Apply clearance buffer - expand both furniture bounding boxes
            if not (
                (new_furn.x + new_furn.width + clearance) <= (furn.x - clearance) or
                (new_furn.x - clearance) >= (furn.x + furn.width + clearance) or
                (new_furn.y + new_furn.height + clearance) <= (furn.y - clearance) or
                (new_furn.y - clearance) >= (furn.y + furn.height + clearance)
            ):
                return furn
        return None

    def distance_to_wall(self, x, y, width, height):
        room_w, room_h = self.room_config["room_width"], self.room_config["room_height"]
        return min(x, y, room_w - (x + width), room_h - (y + height))

    def distance_to_entrance(self, x, y, width, height):
        doors = self.room_config.get("doors", [])
        if not doors:
            return float("inf")
        cx, cy = x + width / 2, y + height / 2
        # Use rectangle geometry helper
        return min(distance_to_rectangle_from_rect(door, cx, cy) for door in doors)
    
    def _compute_placement_difficulty(self, task):
        """
        Compute placement difficulty score for a task.
        Higher score = more difficult = should be placed earlier.
        
        Factors:
        - Area (bigger = harder)
        - Hard constraints (must_touch_wall, avoid_door_zone)
        - Dependencies (items that must be near other items)
        """
        # Get furniture spec
        f_type = task.get("type", "unknown")
        try:
            from core.config_loader import ConfigLoader
            spec = ConfigLoader.get_furniture_spec(f_type)
        except:
            spec = None
        
        # Area factor
        if "spec" in task:
            width = task["spec"].get("width", 1.0)
            height = task["spec"].get("height", 1.0)
            area = width * height
        elif spec:
            area = spec.width * spec.height
        else:
            area = 1.0
        
        # Hard constraints count
        constraints = task.get("constraints", {})
        hard_constraints = 0
        if constraints.get("must_touch_wall", False) or (spec and spec.must_touch_wall):
            hard_constraints += 1
        if constraints.get("avoid_door_zone", False) or (spec and spec.avoid_door_zone):
            hard_constraints += 1
        if constraints.get("require_walkable", False):
            hard_constraints += 1
        
        # Dependency count (items that need to be near other items)
        # This is a simple heuristic - could be enhanced with relationship graph
        dependency_count = 0
        if f_type in ['chair', 'nightstand']:  # Chairs need tables/desks, nightstands need beds
            dependency_count = 1
        
        # Difficulty formula: area * 2 + hard_constraints * 5 + dependencies * 3
        difficulty = area * 2 + hard_constraints * 5 + dependency_count * 3
        
        return difficulty
    
    def _sort_tasks_by_difficulty(self, tasks):
        """
        Sort tasks by placement difficulty (highest first).
        This ensures most constrained items are placed first, reducing late-stage failures.
        """
        # Compute difficulty for each task
        tasks_with_difficulty = [(task, self._compute_placement_difficulty(task)) for task in tasks]
        
        # Sort by difficulty (highest first)
        sorted_tasks = sorted(tasks_with_difficulty, key=lambda x: x[1], reverse=True)
        
        # Log sorting for debugging
        if sorted_tasks:
            self.log(f"[PLACEMENT_ORDER] Difficulty scores:")
            for task, difficulty in sorted_tasks[:5]:  # Log top 5
                self.log(f"  {task.get('type', 'unknown')}: {difficulty:.1f}")
        
        return [task for task, _ in sorted_tasks]
    
    def _score_partial_layout(self, partial_layout: List[Furniture]) -> float:
        """
        Score a partial layout for beam search.
        Uses intermediate quality metrics (placed items only).
        
        Args:
            partial_layout: List of placed furniture (partial layout)
        
        Returns:
            Score in [0, 1] (higher is better)
        """
        if not partial_layout:
            return 0.0
        
        try:
            # Use unified quality scorer if available
            from evaluation.layout_quality import LayoutQualityScorer
            scorer = LayoutQualityScorer(self.room_config)
            result = scorer.evaluate(partial_layout)
            
            # Weight by completion ratio (more items placed = higher weight)
            completion_ratio = len(partial_layout) / max(1, len(self.generation_plan))
            
            # Combine quality score with completion bonus
            score = result.total_score * 0.8 + completion_ratio * 0.2
            
            return score
        except Exception as e:
            # Fallback: simple heuristic based on placed items and spacing
            # Count placed items (more is better)
            item_score = len(partial_layout) / max(1, len(self.generation_plan))
            
            # Check for collisions (fewer is better)
            collision_penalty = 0.0
            for i, item1 in enumerate(partial_layout):
                for item2 in partial_layout[i+1:]:
                    if self.check_overlap(item1, [item2], clearance=0.0):
                        collision_penalty += 0.1
            
            score = item_score - collision_penalty
            return max(0.0, min(1.0, score))
    
    def _beam_search_expand(self, beam: List[Tuple[List[Furniture], float]], 
                           task: Dict, spec, constraints, uid_counter: int) -> List[Tuple[List[Furniture], float]]:
        """
        Expand beam by trying to place next item in all beam states.
        
        Args:
            beam: List of (partial_layout, score) tuples
            task: Current task to place
            spec: Furniture spec
            constraints: Placement constraints
            uid_counter: Current UID counter
        
        Returns:
            Expanded candidates: List of (partial_layout, score) tuples
        """
        expanded = []
        
        for partial_layout, _ in beam:
            # Save current state
            original_placed = self.placed_furniture.copy()
            self.placed_furniture = partial_layout.copy()
            
            # Try to place the item
            placed, new_uid = self.try_place_instance(
                task["type"], spec, constraints, uid_counter
            )
            
            if placed:
                # Successfully placed - score the new partial layout
                new_layout = self.placed_furniture.copy()
                score = self._score_partial_layout(new_layout)
                expanded.append((new_layout, score))
            else:
                # Failed to place - keep original partial layout with penalty
                score = self._score_partial_layout(partial_layout) * 0.9  # Penalty for failure
                expanded.append((partial_layout, score))
            
            # Restore state
            self.placed_furniture = original_placed
        
        return expanded
    
    def _beam_search_step(self, beam: List[Tuple[List[Furniture], float]], 
                         task: Dict, spec, constraints, uid_counter: int,
                         beam_width: int = 5) -> Tuple[List[Tuple[List[Furniture], float]], int]:
        """
        Perform one beam search step: expand beam and select top K.
        
        Args:
            beam: Current beam (list of (partial_layout, score) tuples)
            task: Current task
            spec: Furniture spec
            constraints: Placement constraints
            uid_counter: Current UID counter
            beam_width: Number of partial layouts to keep
        
        Returns:
            (new_beam, updated_uid_counter)
        """
        # Expand all beam states
        expanded = self._beam_search_expand(beam, task, spec, constraints, uid_counter)
        
        # Sort by score (best first)
        expanded.sort(key=lambda x: x[1], reverse=True)
        
        # Keep top K
        new_beam = expanded[:beam_width]
        
        # Update UID counter (use max from all expansions)
        max_uid = uid_counter
        for layout, _ in new_beam:
            if layout:
                # Find max UID in layout
                for item in layout:
                    if hasattr(item, 'id') and '_' in item.id:
                        try:
                            uid_part = int(item.id.split('_')[-1])
                            max_uid = max(max_uid, uid_part)
                        except:
                            pass
        
        return new_beam, max_uid + 1

    def sort_candidates(self, candidates, spec, constraints):
        if constraints.get("avoid_window") or constraints.get("avoid_door"):
            candidates = penalize_candidates(candidates, spec, self.room_config, constraints)
        if constraints.get("must_touch_wall", False):
            return sorted(candidates, key=lambda pos: self.distance_to_wall(pos[0], pos[1], spec.width, spec.height))
        if constraints.get("near_entrance", False):
            return sorted(candidates, key=lambda pos: self.distance_to_entrance(pos[0], pos[1], spec.width, spec.height))
        return candidates

    def get_adjacent_candidates(self, target_type, spec, clearance=0.5):
        adjacent_points = []
        for furn in self.placed_furniture:
            if furn.type != target_type:
                continue
            pad = clearance
            for dx in [-pad - spec.width, furn.width + pad]:
                for dy in [0, furn.height - spec.height]:
                    adjacent_points.append((furn.x + dx, furn.y + dy))
            for dy in [-pad - spec.height, furn.height + pad]:
                for dx in [0, furn.width - spec.width]:
                    adjacent_points.append((furn.x + dx, furn.y + dy))
        return adjacent_points

    def calculate_rotation(self, x, y, width, height, target_center):
        cx, cy = x + width / 2, y + height / 2
        dx, dy = target_center[0] - cx, target_center[1] - cy
        angle = math.degrees(math.atan2(dy, dx)) % 360
        if 45 <= angle < 135:
            return 90
        elif 135 <= angle < 225:
            return 180
        elif 225 <= angle < 315:
            return 270
        else:
            return 0

    def is_reachable(self, grid, room_w, room_h, target_center, f_type="unknown", uid="x"):
        print("[DEBUG] ⛳ ENTERING is_reachable()!!!")
        # Grid dimensions are already in grid cells (from furniture_list_to_grid)
        grid_w = len(grid)
        grid_h = len(grid[0]) if grid else 0
        print(f"[BFS][DEBUG] Grid size: {grid_w}x{grid_h}")
        
        # Convert target center from meters to grid coordinates
        gx = int(target_center[0] / self.grid_size)
        gy = int(target_center[1] / self.grid_size)
        print(f"[BFS][DEBUG] Target center: {target_center} → Goal grid: ({gx}, {gy})")

        blocked = sum(row.count(0) for row in grid)
        total = grid_w * grid_h
        print(f"[BFS][DEBUG] Blocked grid ratio: {100 * blocked / total:.2f}%")

        door_list = self.room_config.get("doors", [])
        if not door_list:
            print("[ERROR] No door found in room config!")
            return False

        visited = [[False for _ in range(grid_h)] for _ in range(grid_w)]
        queue = deque()

        for door in door_list:
            # Convert door coordinates from meters to grid cells
            # Door is [x, y, w, h] in meters, use center for start point
            if len(door) >= 4:
                door_center_x = door[0] + door[2] / 2
                door_center_y = door[1] + door[3] / 2
                sx = int(door_center_x / self.grid_size)
                sy = int(door_center_y / self.grid_size)
            else:
                sx = int(door[0] / self.grid_size)
                sy = int(door[1] / self.grid_size)
            
            # Ensure door start point is within grid bounds
            sx = max(0, min(sx, grid_w - 1))
            sy = max(0, min(sy, grid_h - 1))
            
            print(f"[DEBUG] Grid[{sx}][{sy}] = {grid[sx][sy]}")

            up    = grid[sx][sy+1] if sy + 1 < grid_h else 'N/A'
            left  = grid[sx-1][sy] if sx - 1 >= 0 else 'N/A'
            right = grid[sx+1][sy] if sx + 1 < grid_w else 'N/A'
            print(f"[DEBUG] Around door ({sx},{sy}): up={up}, left={left}, right={right}")

            if grid[sx][sy] == 1:
                for dx, dy in [(-1, 0), (1, 0), (0, 1)]:
                    nx, ny = sx + dx, sy + dy
                    if 0 <= nx < grid_w and 0 <= ny < grid_h and grid[nx][ny] == 0:
                        print(f"[DEBUG][FIX] Opening wall around door at ({nx},{ny})")
                        grid[nx][ny] = 1

            if grid[sx][sy] == 1:
                queue.append((sx, sy))
                visited[sx][sy] = True

        print(f"[BFS] Final door start points in queue: {list(queue)}")

        reachable = False
        while queue:
            x, y = queue.popleft()
            if (x, y) == (gx, gy):
                reachable = True
                break
            for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                nx, ny = x + dx, y + dy
                if 0 <= nx < grid_w and 0 <= ny < grid_h and not visited[nx][ny] and grid[nx][ny] == 1:
                    visited[nx][ny] = True
                    queue.append((nx, ny))

        if reachable:
            print(f"[BFS][SUCCESS] Path to ({gx},{gy}) found.")
        else:
            print(f"[BFS][FAIL] Could not reach goal ({gx},{gy}) from any door.")

        # ✅ Always show grid
        grid_str = ""
        for y in range(grid_h):
            row = ""
            for x in range(grid_w):
                if (x, y) == (gx, gy):
                    row += "🎯"
                elif any(
                    isinstance(door, (list, tuple)) and len(door) >= 2 and 
                    (x, y) == (int((door[0] if len(door) < 4 else door[0] + door[2]/2) / self.grid_size), 
                              int((door[1] if len(door) < 4 else door[1] + door[3]/2) / self.grid_size))
                    for door in door_list
                ):
                    row += "🚪"
                else:
                    row += "🟫" if grid[x][y] == 0 else "⬜"
            grid_str += row + "\n"

        print("[GRID VISUALIZATION]")
        print(grid_str)

        # ✅ Save to txt
        if hasattr(self, "attempt_id"):
            fname = f"output/steps_attempt_{self.attempt_id}/gridmap_{f_type}_{uid}.txt"
        else:
            fname = "output/gridmap_debug.txt"

        save_grid_to_txt(grid_str, fname)
        print(f"[DEBUG] Grid map saved to {fname}")

        return reachable

    # 🔧 加在类中：debug_print_grid()
    def debug_print_grid(self, grid):
        print("[GRID VISUALIZATION]")
        for y in range(len(grid[0])):
            row = ''.join(['🟫' if grid[x][y] == 0 else '⬜' for x in range(len(grid))])
            print(row)

    def furniture_list_to_grid(self, furniture_list: list, room_w: float, room_h: float) -> list[list[int]]:
        # Convert meters to grid cells using GRID_SIZE
        grid_w = int(room_w / self.grid_size)
        grid_h = int(room_h / self.grid_size)
        # 初始化空白 grid（1 可走，0 占用）
        grid = [[1 for _ in range(grid_h)] for _ in range(grid_w)]

        for furniture in furniture_list:
            # Convert furniture bounds to grid coordinates
            gx1 = int(furniture.x / self.grid_size)
            gy1 = int(furniture.y / self.grid_size)
            gx2 = int((furniture.x + furniture.width) / self.grid_size)
            gy2 = int((furniture.y + furniture.height) / self.grid_size)

            for i in range(gx1, min(gx2, grid_w)):
                for j in range(gy1, min(gy2, grid_h)):
                    if 0 <= i < grid_w and 0 <= j < grid_h:
                        grid[i][j] = 0
        return grid

    def log_attempt(self, f_type, x, y, rot, success, reason=None, conflict=None):
        entry = {
            "type": f_type,
            "x": x,
            "y": y,
            "rot": rot,
            "success": success,
            "reason": reason,
            "conflict": conflict,
        }
        self.attempt_log.append(entry)
        msg = f"[WFC][{f_type}] ({x}, {y}) rot={rot}° → "
        msg += "✅ Placed" if success else f"❌ Failed ({reason}, conflict={conflict})"
        self.log(msg)

    def backtrack_last_k(self, k: int):
        removed = []
        for _ in range(k):
            if self.placed_furniture:
                removed.append(self.placed_furniture.pop())
        self.log(f"[Backtrack] Removed last {len(removed)} furniture: {[f.type for f in removed]}")
        return removed

    def try_place_instance(self, f_type, spec, constraints, uid_counter, respect_scope=True):
        must_be_adjacent_to = constraints.get("must_be_adjacent_to", None)
        clearance = float(constraints.get("clearance", 0.5))
        must_face_type = constraints.get("must_face")
        require_walkable = constraints.get("require_walkable", False)

        if must_be_adjacent_to:
            # get_adjacent_candidates returns (x, y) tuples without rotation
            # Convert to (x, y, 0) format for consistency
            adjacent_points = self.get_adjacent_candidates(must_be_adjacent_to, spec, clearance)
            candidates = [(x, y, 0) for x, y in adjacent_points]
        else:
            candidates = generate_candidate_positions_with_rotation(
                spec.width, spec.height,
                self.room_config["room_width"],
                self.room_config["room_height"],
                grid_sizes=[1.0, 0.5],
                rotation_angles=[0, 90, 180, 270]
            )
            candidates = self.sort_candidates(candidates, spec, constraints)
            
            # Phase 7: Filter candidates by modification scope
            if respect_scope and hasattr(self, 'modification_scope') and self.modification_scope:
                filtered_candidates = []
                for candidate in candidates:
                    x, y = candidate[0], candidate[1]
                    if self.modification_scope.contains_item(f"temp_{f_type}", x, y, spec.width, spec.height):
                        filtered_candidates.append(candidate)
                if filtered_candidates:
                    candidates = filtered_candidates

        def _softmax(x: np.ndarray) -> np.ndarray:
            e = np.exp(x - x.max())
            return e / e.sum()

        scores = []
        for i, (x, y, rot) in enumerate(candidates):
            # Calculate center in pixel coordinates (footprint-aware)
            center_x = x + spec.width / 2
            center_y = y + spec.height / 2
            px = int(center_x * self.meters2pix)
            py = int(center_y * self.meters2pix)
            
            if 0 <= py < self.prob_map.shape[0] and 0 <= px < self.prob_map.shape[1]:
                # Phase 3.2: Footprint-aware probability scoring
                # Compute probability over the entire furniture footprint (better for large furniture)
                gx1 = max(0, int(x * self.meters2pix))
                gy1 = max(0, int(y * self.meters2pix))
                gx2 = min(self.prob_map.shape[1], int((x + spec.width) * self.meters2pix))
                gy2 = min(self.prob_map.shape[0], int((y + spec.height) * self.meters2pix))
                
                if gx2 > gx1 and gy2 > gy1:
                    footprint = self.prob_map[gy1:gy2, gx1:gx2]
                    # Use minimum probability (most conservative) to avoid placing in bad zones
                    p_val = float(footprint.min()) if footprint.size > 0 else 1e-3
                else:
                    # Fallback to center point if footprint is invalid
                    p_val = self.prob_map[py, px]
            else:
                p_val = 1e-3
            rule_pen = self.rule_penalty(f_type, x, y, rot)
            
            # Phase 9: Add proximity scoring for "near window" and other proximity constraints
            proximity_bonus = self._score_proximity_constraints(f_type, x, y, constraints)
            
            # Phase 3: Add orientation scoring for focal points
            orientation_score = self.orientation_scorer.score_orientation(
                x, y, spec.width, spec.height, rot, f_type
            )
            orientation_bonus = orientation_score * 1.5  # Weight orientation importance
            
            # Phase 4: Add traffic flow penalty
            traffic_penalty = self.traffic_flow_analyzer.score_candidate_position(
                x, y, spec.width, spec.height, self.placed_furniture
            ) * 2.0  # Weight traffic flow importance
            
            # Phase 5: Add light quality scoring
            light_score = self.light_model.score_position_for_light(
                x, y, spec.width, spec.height, f_type
            )
            light_bonus = light_score * 1.0  # Weight light importance
            
            # Check if furniture blocks light
            blocks_light, blocking_score = self.light_model.check_blocks_light(
                x, y, spec.width, spec.height, f_type
            )
            light_blocking_penalty = blocking_score * 2.0 if blocks_light else 0.0
            
            # Phase 6: Add aesthetic scoring
            aesthetic_score = self.aesthetic_scorer.score_candidate_aesthetic(
                x, y, spec.width, spec.height, self.placed_furniture
            )
            aesthetic_bonus = aesthetic_score * 0.5  # Weight aesthetic importance
            
            # Phase 7: Add archetype scoring
            room_type = self.room_config.get("room_type", "bedroom")
            archetype_bonus = self.archetype_manager.score_candidate_by_archetype(
                f_type, x, y, spec.width, spec.height,
                self.placed_furniture, self.room_config, room_type
            ) * 0.3  # Weight archetype importance
            
            # Phase 8: Add feature constraints (outlets, vents, switches)
            outlet_score = self.feature_manager.score_outlet_proximity(
                x, y, spec.width, spec.height, f_type
            )
            outlet_bonus = outlet_score * 0.5  # Weight outlet importance
            
            # Check if blocks features
            blocks_feature, blocked_feature = self.feature_manager.check_blocks_feature(
                x, y, spec.width, spec.height
            )
            feature_blocking_penalty = 5.0 if blocks_feature else 0.0  # Heavy penalty
            
            scores.append(self._w_rule * rule_pen + self._w_prob * (1.0 / (p_val + 1e-6)) - proximity_bonus - orientation_bonus + traffic_penalty - light_bonus + light_blocking_penalty - aesthetic_bonus - archetype_bonus - outlet_bonus + feature_blocking_penalty)

        if scores:
            probs = _softmax(-np.array(scores) / self._tau)
            indices = np.arange(len(candidates))
            nonzero_mask = probs > 1e-6
            valid_indices = indices[nonzero_mask]
            valid_probs = probs[nonzero_mask]
            valid_probs = valid_probs / valid_probs.sum()

            # 限制采样个数为有效候选个数
            sample_size = min(len(valid_indices), len(candidates))
            shuffled_indices = np.random.choice(valid_indices, size=sample_size, replace=False, p=valid_probs)

            # 拼出新候选列表（如不足，可追加原顺序候选）
            candidates = [candidates[i] for i in shuffled_indices] + [
                c for i, c in enumerate(candidates) if i not in shuffled_indices
            ]

        for pos in candidates:
            # Extract rotation from candidate tuple (x, y, rot)
            # Default to 0 if candidate doesn't include rotation (for backward compatibility)
            rotation = pos[2] if len(pos) >= 3 else 0
            
            # Phase 3: Override rotation based on focal points if no explicit constraint
            if not must_face_type:
                # Calculate optimal rotation toward focal points
                _, best_fp, optimal_rotation = self.orientation_scorer.score_position_for_focal_point(
                    pos[0], pos[1], spec.width, spec.height, f_type
                )
                if best_fp:
                    rotation = optimal_rotation
            
            # Override rotation if must_face_type constraint is specified
            if must_face_type:
                targets = [f for f in self.placed_furniture if f.type == must_face_type]
                if targets:
                    center = (targets[0].x + targets[0].width / 2, targets[0].y + targets[0].height / 2)
                    rotation = self.calculate_rotation(pos[0], pos[1], spec.width, spec.height, center)

            new_furn = Furniture(
                id=f"{f_type}_{uid_counter}",
                x=pos[0],
                y=pos[1],
                width=spec.width,
                height=spec.height,
                type=f_type,
                rotation=rotation
            )

            # Phase 2: Get clearance buffer from usage zones
            usage_zone = self.usage_zone_manager.get_usage_zone(f_type)
            if usage_zone:
                # Use maximum clearance from usage zone
                clearance_buffer = self.usage_zone_manager.get_max_clearance(f_type)
            else:
                # Fallback to constraint-specified clearance
                clearance_buffer = constraints.get('clearance_buffer', 0.0)
            
            conflict = self.check_overlap(new_furn, self.placed_furniture, clearance=clearance_buffer)
            if conflict:
                self.log_attempt(f_type, pos[0], pos[1], rotation, success=False, reason="overlap", conflict=conflict.type)
                continue

            if require_walkable:
                temp = self.placed_furniture + [new_furn]
                center = (new_furn.x + new_furn.width / 2, new_furn.y + new_furn.height / 2)
                grid = self.furniture_list_to_grid(temp, self.room_config["room_width"], self.room_config["room_height"])
                if not self.is_reachable(grid, self.room_config["room_width"], self.room_config["room_height"], center):
                    self.log_attempt(f_type, pos[0], pos[1], rotation, success=False, reason="not_reachable")
                    continue
            else:
                # 即使不 require_walkable 也进行调试打印
                temp = self.placed_furniture + [new_furn]
                center = (new_furn.x + new_furn.width / 2, new_furn.y + new_furn.height / 2)
                grid = self.furniture_list_to_grid(temp, self.room_config["room_width"], self.room_config["room_height"])
                _ = self.is_reachable(grid, self.room_config["room_width"], self.room_config["room_height"], center, f_type=f_type, uid=f"{uid_counter}")
            
            # Phase 2: Check usage zone access clearances
            access_valid, access_reason = self.usage_zone_manager.check_access_clearance(
                new_furn, self.placed_furniture, self.room_config
            )
            
            if not access_valid:
                self.log_attempt(f_type, pos[0], pos[1], rotation, success=False, reason="insufficient_clearance", conflict=access_reason)
                continue
            
            # Phase 9: Record reasoning for successful placement
            reasons = []
            if hasattr(self, 'orientation_scorer'):
                _, best_fp, _ = self.orientation_scorer.score_position_for_focal_point(
                    pos[0], pos[1], spec.width, spec.height, f_type
                )
                if best_fp:
                    reasons.append(f"Facing {best_fp.description}")
            
            if hasattr(self, 'feature_manager'):
                outlet_score = self.feature_manager.score_outlet_proximity(
                    pos[0], pos[1], spec.width, spec.height, f_type
                )
                if outlet_score > 0.7:
                    reasons.append("Near outlet for power")
            
            if hasattr(self, 'light_model'):
                light_quality = self.light_model.get_light_quality(
                    pos[0] + spec.width / 2, pos[1] + spec.height / 2
                )
                if light_quality > 0.7:
                    reasons.append("Good natural light")
            
            if hasattr(self, 'reasoning_tracker') and reasons:
                self.reasoning_tracker.start_placement(new_furn.id, f_type)
                self.reasoning_tracker.record_chosen_position(
                    (pos[0], pos[1]), rotation, reasons
                )
                self.reasoning_tracker.finalize_placement()
            
            self.placed_furniture.append(new_furn)
            self.log_attempt(f_type, pos[0], pos[1], rotation, success=True)

            # ✅ 放置成功后：更新概率图
            from generation.propagate_utils import gaussian_propagate
            gaussian_propagate(
                self.prob_map,
                center_xy=(pos[0], pos[1]),
                meters2pix=self.meters2pix,
                sigma=0.6,
                clearance=clearance
            )

            self.fail_counter = 0
            return True, uid_counter + 1

        self.fail_counter += 1
        return False, uid_counter
    
    def _place_dependent_furniture(
        self,
        primary: Furniture,
        uid_counter: int,
        primary_constraints: Dict[str, Any]
    ) -> int:
        """
        Phase 1: Place furniture that depends on the primary furniture.
        
        Args:
            primary: The primary furniture that was just placed
            uid_counter: Current UID counter
            primary_constraints: Constraints from primary furniture
            
        Returns:
            Updated uid_counter
        """
        relationships = self.relationship_graph.get_dependents(primary.type)
        
        for relationship in relationships:
            # Check if dependent is already in the plan
            dependent_in_plan = any(
                task.get("type") == relationship.dependent_type 
                for task in self.generation_plan
            )
            
            # Skip if conditional and not in plan, or if already placed
            if relationship.conditional and not dependent_in_plan:
                continue
            
            # Check if already placed
            already_placed = any(
                f.type == relationship.dependent_type 
                for f in self.placed_furniture
            )
            if already_placed:
                continue
            
            # Calculate dependent position(s)
            try:
                spec = ConfigLoader.get_furniture_spec(relationship.dependent_type)
            except Exception:
                self.log(f"⚠️  Unknown dependent furniture type: '{relationship.dependent_type}'")
                continue
            
            positions = self.relationship_graph.calculate_dependent_position(
                primary, relationship, self.room_config
            )
            
            # Try to place each dependent position
            for pos_idx, (x, y, rotation) in enumerate(positions):
                if pos_idx >= relationship.count:
                    break
                
                dependent = Furniture(
                    id=f"{relationship.dependent_type}_{uid_counter}",
                    x=x,
                    y=y,
                    width=spec.width,
                    height=spec.height,
                    type=relationship.dependent_type,
                    rotation=rotation
                )
                
                # Check if position is valid
                conflict = self.check_overlap(dependent, self.placed_furniture)
                if conflict:
                    # Try to find nearby valid position
                    valid_pos = self._find_nearby_valid_position(
                        dependent, x, y, relationship.distance_range
                    )
                    if valid_pos:
                        dependent.x, dependent.y = valid_pos
                        conflict = self.check_overlap(dependent, self.placed_furniture)
                
                if not conflict:
                    # Check bounds
                    if (dependent.x >= 0 and dependent.y >= 0 and
                        dependent.x + dependent.width <= self.room_config["room_width"] and
                        dependent.y + dependent.height <= self.room_config["room_height"]):
                        
                        self.placed_furniture.append(dependent)
                        uid_counter += 1
                        self.log(f"[RELATIONSHIP] Placed {relationship.dependent_type} relative to {primary.type}")
                        
                        # Update probability map
                        from generation.propagate_utils import gaussian_propagate
                        gaussian_propagate(
                            self.prob_map,
                            center_xy=(dependent.x, dependent.y),
                            meters2pix=self.meters2pix,
                            sigma=0.6,
                            clearance=0.5
                        )
                    else:
                        self.log(f"[RELATIONSHIP] Dependent {relationship.dependent_type} out of bounds, skipping")
                else:
                    self.log(f"[RELATIONSHIP] Could not place {relationship.dependent_type} due to conflict")
        
        return uid_counter
    
    def _find_nearby_valid_position(
        self,
        furniture: Furniture,
        preferred_x: float,
        preferred_y: float,
        distance_range: Tuple[float, float]
    ) -> Optional[Tuple[float, float]]:
        """Find a nearby valid position if preferred position conflicts"""
        # Try positions in a spiral around preferred position
        step = 0.2
        max_radius = distance_range[1] if len(distance_range) > 1 else 1.0
        
        for radius in np.arange(step, max_radius + step, step):
            for angle in np.arange(0, 2 * math.pi, math.pi / 4):
                x = preferred_x + radius * math.cos(angle)
                y = preferred_y + radius * math.sin(angle)
                
                # Check bounds
                if (x >= 0 and y >= 0 and
                    x + furniture.width <= self.room_config["room_width"] and
                    y + furniture.height <= self.room_config["room_height"]):
                    
                    test_furn = Furniture(
                        id=furniture.id,
                        x=x, y=y,
                        width=furniture.width,
                        height=furniture.height,
                        type=furniture.type,
                        rotation=furniture.rotation
                    )
                    
                    if not self.check_overlap(test_furn, self.placed_furniture):
                        return (x, y)
        
        return None

    def export_attempt_log(self, path=None):
        if path is None:
            path = os.path.join("output", f"steps_attempt_{self.attempt_id}", "attempt_log.json")
        os.makedirs(os.path.dirname(path), exist_ok=True)

        try:
            with open(path, "w") as f:
                json.dump(self.attempt_log, f, indent=2)
            self.log(f"[Log] Attempt log exported to {path}")
        except Exception as e:
            self.log(f"[Log] Failed to export attempt log: {e}")

    def export_failure_log(self, path=None):
        if path is None:
            path = os.path.join("output", f"steps_attempt_{self.attempt_id}", "failures.json")
        os.makedirs(os.path.dirname(path), exist_ok=True)

        try:
            with open(path, "w") as f:
                json.dump(self.failures, f, indent=2)
            self.log(f"[Log] Failure log exported to {path}")
        except Exception as e:
            self.log(f"[Log] Failed to export failure log: {e}")

    def plot_current_layout(self, save_path=None):
        """Helper method for plotting the current layout"""
        return plot_layout(
            self.placed_furniture,
            self.room_config["room_width"],
            self.room_config["room_height"],
            save_path=save_path
        )

    def append_to_attempt_log(self, record: dict):
        record.setdefault("source", "fallback")  # 标记 fallback 来源
        self.attempt_log.append(record)

    def generate(self, furniture_plan, visualize_steps=False, output_dir=None, use_wfc_core=False, existing_layout=None):
        # Phase 1: Handle existing layout if provided
        self.existing_layout_for_change = existing_layout  # Store for change calculation
        if existing_layout is not None:
            from interfaces.layout_loader import LayoutLoader
            from core.furniture import FurnitureStatus, Movability
            
            # Convert to internal format
            internal = LayoutLoader.convert_to_internal_format(existing_layout)
            
            # Add LOCKED and EXISTING items as fixed obstacles
            for furniture in internal["existing_items"]:
                if furniture.status == FurnitureStatus.LOCKED:
                    furniture.movability = Movability.FIXED
                self.placed_furniture.append(furniture)
                self.log(f"[EXISTING] Keeping {furniture.id} ({furniture.type}) at ({furniture.x:.2f}, {furniture.y:.2f})")
            
            # Handle MUST_MOVE items
            for furniture in internal["must_move_items"]:
                self.log(f"[MUST_MOVE] Will relocate {furniture.id} ({furniture.type})")
                furniture_plan.append({
                    "type": furniture.type,
                    "count": 1,
                    "must_move_id": furniture.id
                })
            
            # Handle REMOVING items
            for item_id in internal["removing_items"]:
                self.log(f"[REMOVING] Excluding {item_id} from generation")
            
            # Handle REPLACING items
            for replacement in internal["replacing_items"]:
                old_item = replacement["old_item"]
                new_spec = replacement["new_spec"]
                self.log(f"[REPLACING] Replacing {old_item.id} ({old_item.type}) with {new_spec.get('type', 'unknown')}")
                furniture_plan.append({
                    "type": new_spec.get("type", old_item.type),
                    "count": 1,
                    "replacing_id": old_item.id
                })
        
        # 生成 Zone-WFC 概率图
        room_cfg = ConfigLoader.get_room_config()
        _, self.prob_map = ZoneWFC(
                (room_cfg["room_width"], room_cfg["room_height"]),
                self.grid_size
        ).run()

        self.output_dir = output_dir
        if use_wfc_core:
            return self.run_true_wfc()
        uid_counter = 0
        self.attempt_id = len(self.attempt_log)
        frames = []  # 🆕 保存每一步的布局快照

        if visualize_steps:
            if output_dir is None:
                output_dir = os.path.abspath(os.path.join("output", f"steps_attempt_{self.attempt_id}"))
            os.makedirs(output_dir, exist_ok=True)

        # Phase 3.1: Sort tasks by placement difficulty (most constrained first)
        sorted_plan = self._sort_tasks_by_difficulty(self.generation_plan)
        self.log(f"[PLACEMENT_ORDER] Sorted {len(sorted_plan)} tasks by difficulty")

        for task in sorted_plan:
            f_type = task["type"]
            count = task.get("count", 1)
            
            # Phase 1: Handle MUST_MOVE and REPLACING items
            must_move_id = task.get("must_move_id")
            replacing_id = task.get("replacing_id")
            
            if must_move_id:
                # Find the item that must move and remove it from placed_furniture
                self.placed_furniture = [f for f in self.placed_furniture if f.id != must_move_id]
                self.log(f"[MUST_MOVE] Removed {must_move_id} for relocation")
            
            if replacing_id:
                # Find the item being replaced and remove it
                self.placed_furniture = [f for f in self.placed_furniture if f.id != replacing_id]
                self.log(f"[REPLACING] Removed {replacing_id} for replacement")

            try:
                spec = ConfigLoader.get_furniture_spec(f_type)
            except Exception as e:
                self.log(f"⚠️  Unknown furniture type: '{f_type}' in furniture_rules.json")
                continue
            
            # Fix Issue 1.2: Override with YAML spec if provided
            if "spec" in task:
                spec.width = task["spec"].get("width", spec.width)
                spec.height = task["spec"].get("height", spec.height)
            
            # Fix Issue 1.1: Extract constraints from nested structure
            task_constraints = task.get("constraints", {})
            # Merge with defaults from furniture_rules.json
            default_constraints = {
                "must_touch_wall": spec.must_touch_wall,
                "avoid_door_zone": spec.avoid_door_zone,
                "require_walkable": getattr(spec, "require_walkable", False)
            }
            constraints = {**default_constraints, **task_constraints}

            # Phase 3.3: Use beam search if enabled, otherwise use standard placement
            if self.use_beam_search and count == 1:
                # Initialize beam with current state
                beam = [(self.placed_furniture.copy(), self._score_partial_layout(self.placed_furniture))]
                
                # Perform beam search step
                new_beam, uid_counter = self._beam_search_step(
                    beam, task, spec, constraints, uid_counter, self.beam_width
                )
                
                # Select best from beam
                if new_beam:
                    best_layout, best_score = new_beam[0]
                    self.placed_furniture = best_layout.copy()
                    placed = len(best_layout) > len(beam[0][0])
                    
                    if placed:
                        self.log(f"[BEAM_SEARCH] Placed {f_type} (beam score: {best_score:.3f})")
                    else:
                        self.failures.append({"type": f_type, "index": 0})
                        self.log(f"[BEAM_SEARCH] Failed to place {f_type}")
                else:
                    placed = False
                    self.failures.append({"type": f_type, "index": 0})
                
                if placed:
                    # Phase 1: Place dependent furniture immediately after primary
                    primary_furniture = self.placed_furniture[-1]  # Just placed
                    self._place_dependent_furniture(primary_furniture, uid_counter, constraints)
            else:
                # Standard placement with backtracking
                for i in range(count):
                    placed = False
                    for attempt in range(self.max_attempts_per_furniture):
                        placed, uid_counter = self.try_place_instance(f_type, spec, constraints, uid_counter)
                        if placed:
                            break

                    if not placed:
                        self.fail_counter += 1

                        if self.fail_counter > self.fail_threshold:
                            self.log("🔁 [Auto-Backtrack] Triggered due to continuous failure.")
                            self.log(f"[Fail Counter] {self.fail_counter} / {self.fail_threshold}")

                            # ✅ 记录这次触发了回溯的家具信息
                            self.backtrack_history.append({
                                "type": f_type,
                                "fail_count": self.fail_counter,
                                "remaining_backtracks": self.backtrack_attempts_remaining,
                                "index": i,
                                "triggered_at_uid": uid_counter
                            })

                            self.backtrack_last_k(k=3)
                            self.backtrack_attempts_remaining -= 1
                            self.fail_counter = 0

                    if not placed:
                        self.failures.append({"type": f_type, "index": i})
                        self.log(f"[FAIL] Could not place {f_type} #{i+1}")

                    if placed:
                        # Phase 1: Place dependent furniture immediately after primary
                        primary_furniture = self.placed_furniture[-1]  # Just placed
                        self._place_dependent_furniture(primary_furniture, uid_counter, constraints)
                    
                    if visualize_steps:
                        layout_path = os.path.join(output_dir, f"step_{uid_counter}_{f_type}.png")
                        plot_layout(
                            self.placed_furniture.copy(),
                            self.room_config["room_width"],
                            self.room_config["room_height"],
                            save_path=layout_path,
                            title=f"Placed {f_type.upper()} ({i + 1}/{count})"
                        )
                        frames.append(self.placed_furniture.copy())  # 🆕 添加帧

        # Phase 4: Final traffic flow check
        if self.placed_furniture:
            traffic_score, traffic_issues = self.traffic_flow_analyzer.score_traffic_flow(self.placed_furniture)
            if traffic_issues:
                self.log(f"[TRAFFIC FLOW] Score: {traffic_score:.2f}, Issues: {len(traffic_issues)}")
                for issue in traffic_issues[:3]:  # Log first 3 issues
                    self.log(f"  - {issue}")
        
        self.success = (len(self.failures) == 0)
        self.hybrid_failed_items = [f["type"] for f in self.failures]

        if not self.success and ConfigLoader.is_fallback_enabled():
            self._used_fallback = True
            self._success = True
            fallback_plan = [{"type": t} for t in self.hybrid_failed_items]
            self.generate_fallback_layout(fallback_plan)

            if visualize_steps:
                plot_layout(
                    self.placed_furniture.copy(),
                    self.room_config["room_width"],
                    self.room_config["room_height"],
                    save_path=os.path.join(output_dir, f"fallback_layout.png"),
                    title="Fallback Layout"
                )
                frames.append(self.placed_furniture.copy())  # ✅ 添加 fallback 帧

            self.log("⚠️ Layout generation failed. Fallback layout produced.")
            self.log(f"🛠️ Fallback activated. Fallback layout saved as: {output_dir}/fallback_layout.png")

        # 🆕 保存视频
        if visualize_steps and frames:
            video_path = os.path.join(output_dir, "layout_animation.mp4")
            self.generate_video(frames, save_path=video_path, fps=1)

        self.export_attempt_log()
        self.export_failure_log()

        if len(self.failures) == 0:
            self._success = True
            self.log("✅ Layout generation succeeded without fallback.")
        elif self.used_fallback:
            self._success = True
            self.log("✅ Layout generation succeeded with fallback.")
        else:
            self.success = False
            self.log("❌ Layout generation failed with no fallback.")

        # Count how many furniture items should have been placed
        expected_furn_count = sum(
            int(f["count"]) if "count" in f else 1 for f in furniture_plan
        )
        actual_furn_count = len(self.placed_furniture)

        if actual_furn_count < expected_furn_count:
            self.success = False
            # Save the names of items that failed to be placed
            self.hybrid_failed_items = [
                f["type"] for f in furniture_plan
                if sum(1 for p in self.placed_furniture if p.type == f["type"]) < f.get("count", 1)
            ]
        else:
            self.success = True

        expected_furn_count = sum(
            int(f["count"]) if "count" in f else 1 for f in furniture_plan
        )
        actual_furn_count = len(self.placed_furniture)

        if actual_furn_count < expected_furn_count:
            self.success = False
            self.hybrid_failed_items = [
                f["type"] for f in furniture_plan
                if sum(1 for p in self.placed_furniture if p.type == f["type"]) < (f.get("count", 1))
            ]
        else:
            self.success = True
        
        # Phase 5.2: Polish layout with local search if generation was successful
        if self.success and len(self.placed_furniture) > 0:
            try:
                self.polish_layout(max_iterations=50)
            except Exception as e:
                self.log(f"⚠️ Layout polish failed: {e}")

        return self.placed_furniture

    def generate_fallback_layout(self, furniture_plan):
        self.log("[Fallback] Generating default fallback layout...")
        uid_counter = 1000
        self._used_fallback = True

        if isinstance(furniture_plan, list):
            if all(isinstance(item, dict) and "type" in item for item in furniture_plan):
                fallback_items = []
                for item in furniture_plan:
                    if isinstance(item, dict) and "type" in item:
                        f_type = item["type"]
                        count = item.get("count", 1)
                        fallback_items.extend([f_type] * count)
                    elif isinstance(item, str):
                        fallback_items.append(item)
                    else:
                        raise ValueError("Invalid format in furniture_plan.yaml. Must be list of dicts or strings.")
            elif all(isinstance(item, str) for item in furniture_plan):
                fallback_items = list(set(furniture_plan))
            else:
                raise ValueError("Invalid format in furniture_plan.yaml. Must be list of dicts (with 'type') or list of strings.")
        else:
            raise ValueError("furniture_plan must be a list.")

        for f_type in fallback_items:
            try:
                spec = ConfigLoader.get_furniture_spec(f_type)
                candidates = generate_candidate_positions(spec, self.room_config)
                candidates = entropy_sort_candidates(
                    penalize_candidates(
                        generate_candidate_positions(spec, self.room_config),
                        spec,
                        self.room_config,
                        {}
                    ),
                    self.placed_furniture,
                    self.room_config,
                    spec
                )
                for candidate in candidates:
                    try:
                        x, y = candidate[:2]
                    except Exception as e:
                        self.log(f"[Fallback] Invalid candidate for {f_type}: {candidate}, Error: {e}")
                        continue

                    furn = Furniture(
                        id=f"{f_type}_{uid_counter}",
                        x=x,
                        y=y,
                        width=spec.width,
                        height=spec.height,
                        type=f_type,
                        rotation=0
                    )
                    success, reason = force_place_furniture(
                        self.placed_furniture, furn, allow_overlap=False
                    )
                    self.log_attempt(f_type, x, y, 0, success=success, reason=f"fallback_{reason}")
                    self.append_to_attempt_log({
                        "type": f_type,
                        "x": x,
                        "y": y,
                        "rotation": 0,
                        "success": success,
                        "reason": f"fallback_{reason}",
                        "source": "fallback"
                    })
                    if success:
                        uid_counter += 1
                        break
                else:
                    self.log(f"[Fallback] No space found for {f_type}")
            except Exception as e:
                self.log(f"[Fallback] Could not place fallback {f_type}: {e}")

        # 🆕 Use attempt_id in output dir
        try:
            output_dir = os.path.abspath(os.path.join("output", f"steps_attempt_{self.attempt_id}"))
            os.makedirs(output_dir, exist_ok=True)
        except Exception as e:
            self.log(f"[Fallback] Could not create output directory: {e}")
            return

        # ✅ Save encoding
        if len(self.placed_furniture) >= len(fallback_items):
            try:
                fallback_vec = encode_fallback_state(self.room_config, self.placed_furniture)
                np.save(os.path.join(output_dir, "fallback_encoding.npy"), fallback_vec)
                self.log(f"[Fallback] Encoded fallback layout saved to {output_dir}/fallback_encoding.npy")
            except Exception as e:
                self.log(f"[Fallback] Failed to encode fallback layout: {e}")

        # ✅ Save fallback JSON
        try:
            layout_json = [f.to_dict() if isinstance(f, Furniture) else dict(f) for f in self.placed_furniture]
            with open(os.path.join(output_dir, "fallback_layout.json"), "w") as f:
                json.dump(layout_json, f, indent=2)
            self.log(f"[Fallback] Layout JSON saved to {output_dir}/fallback_layout.json")
        except Exception as e:
            self.log(f"[Fallback] Could not save fallback JSON: {e}")

        # ✅ Save fallback layout image
        try:
            self.plot_current_layout(save_path=os.path.join(output_dir, "fallback.png"))
            self.log(f"[Fallback] Layout visualization saved to {output_dir}/fallback.png")
        except Exception as e:
            self.log(f"[Fallback] Could not plot fallback layout: {e}")

        return self.placed_furniture

    def generate_video(self, frames: list, save_path="layout_process.mp4", fps=1):
        fig, ax = plt.subplots()
        room_w, room_h = self.room_config["room_width"], self.room_config["room_height"]
        ax.set_xlim(0, room_w)
        ax.set_ylim(0, room_h)
        ax.set_aspect('equal')
        ax.set_title("Layout Generation Process")

        def init():
            ax.clear()
            ax.set_xlim(0, room_w)
            ax.set_ylim(0, room_h)
            ax.set_aspect('equal')

        def draw_frame(i):
            ax.clear()
            ax.set_xlim(0, room_w)
            ax.set_ylim(0, room_h)
            ax.set_aspect('equal')
            ax.set_title(f"Step {i + 1}/{len(frames)}")

            for furn in frames[i]:
                rect = patches.Rectangle(
                    (furn.x, furn.y),
                    furn.width,
                    furn.height,
                    angle=furn.rotation,
                    linewidth=1,
                    edgecolor='black',
                    facecolor='skyblue',
                    alpha=0.8
                )
                ax.add_patch(rect)
                ax.text(
                    furn.x + furn.width / 2,
                    furn.y + furn.height / 2,
                    furn.type,
                    ha='center', va='center',
                    fontsize=6
                )

        anim = animation.FuncAnimation(fig, draw_frame, init_func=init, frames=len(frames), interval=1000 / fps)
        anim.save(save_path, writer='ffmpeg')
        plt.close(fig)
        self.log(f"[Video] Layout animation saved to {save_path}")

    def _score_proximity_constraints(self, f_type: str, x: float, y: float, constraints: Dict[str, Any]) -> float:
        """
        Phase 9: Score proximity to targets (windows, doors, other furniture).
        Returns a bonus (negative value reduces penalty, positive increases score).
        """
        bonus = 0.0
        # Use actual furniture center based on spec (will be updated when spec is available)
        # For now, approximate - this will be called with actual spec dimensions
        furniture_center = (x + 0.5, y + 0.5)  # Approximate center
        
        # Near window constraint
        if constraints.get('near_window'):
            windows = self.room_config.get("windows", [])
            if windows:
                min_dist = float('inf')
                for window in windows:
                    dist = distance_to_rectangle_from_rect(window, furniture_center[0], furniture_center[1])
                    min_dist = min(min_dist, dist)
                
                # Bonus decreases with distance (closer = higher bonus)
                # Max bonus of 2.0 for very close (< 0.5m), decreases to 0 at 2.0m
                if min_dist < 2.0:
                    bonus += max(0, 2.0 - min_dist)
        
        # Near door constraint
        if constraints.get('near_door'):
            doors = self.room_config.get("doors", [])
            if doors:
                min_dist = float('inf')
                for door in doors:
                    dist = distance_to_rectangle_from_rect(door, furniture_center[0], furniture_center[1])
                    min_dist = min(min_dist, dist)
                
                if min_dist < 2.0:
                    bonus += max(0, 1.5 - min_dist)
        
        # Away from door constraint
        if constraints.get('avoid_door_zone') or constraints.get('min_door_distance'):
            doors = self.room_config.get("doors", [])
            min_distance = constraints.get('min_door_distance', 1.5)
            if doors:
                min_dist = float('inf')
                for door in doors:
                    dist = distance_to_rectangle_from_rect(door, furniture_center[0], furniture_center[1])
                    min_dist = min(min_dist, dist)
                
                # Penalty if too close
                if min_dist < min_distance:
                    bonus -= (min_distance - min_dist) * 2.0  # Penalty for being too close
        
        # Near specific furniture type
        if constraints.get('must_be_adjacent_to'):
            target_type = constraints['must_be_adjacent_to']
            target_furniture = [f for f in self.placed_furniture if f.type == target_type]
            if target_furniture:
                min_dist = float('inf')
                for target in target_furniture:
                    target_center = (target.x + target.width/2, target.y + target.height/2)
                    dist = ((furniture_center[0] - target_center[0])**2 + 
                           (furniture_center[1] - target_center[1])**2)**0.5
                    min_dist = min(min_dist, dist)
                
                # Bonus for being close (within 1.0m)
                if min_dist < 1.0:
                    bonus += max(0, 1.5 - min_dist)
        
        return bonus
    
    def rule_penalty(self, f_type: str, x: float, y: float, rot: float) -> float:
        """
        用于对候选位置打分：越低越好。你可以整合对墙体距离、中央冲突、对称性等规则。
        目前返回一个简单的 penalty 示例。
        """
        penalty = 0.0
        # 示例: 靠近边缘加分
        w = self.room_config["room_width"]
        h = self.room_config["room_height"]
        margin = min(x, w - x, y, h - y)
        if margin < 1.0:
            penalty += (1.0 - margin) * 2  # 距离边太近 → penalty↑
        return penalty
    
    def polish_layout(self, max_iterations=50):
        """
        Local search improvement: try small moves/rotations to improve layout score.
        
        Args:
            max_iterations: Maximum number of improvement iterations
        
        Returns:
            Updated placed_furniture list
        """
        from evaluation.scorer import RuleIntegratedScorer
        from core.furniture import FurnitureStatus
        
        scorer = RuleIntegratedScorer(self.room_config)
        current_score = scorer.calculate_layout_score(self.placed_furniture)
        
        improved = True
        iterations = 0
        
        self.log(f"[POLISH] Starting layout polish (initial score: {current_score:.2f})")
        
        while improved and iterations < max_iterations:
            improved = False
            iterations += 1
            
            for furn in self.placed_furniture:
                # Skip locked furniture
                if hasattr(furn, 'status') and furn.status == FurnitureStatus.LOCKED:
                    continue
                
                # Try small translations
                for dx, dy in [(0.5, 0), (-0.5, 0), (0, 0.5), (0, -0.5)]:
                    new_x = furn.x + dx
                    new_y = furn.y + dy
                    
                    # Check bounds
                    if (new_x >= 0 and new_y >= 0 and
                        new_x + furn.width <= self.room_config["room_width"] and
                        new_y + furn.height <= self.room_config["room_height"]):
                        
                        test_furn = Furniture(
                            id=furn.id, x=new_x, y=new_y,
                            width=furn.width, height=furn.height,
                            type=furn.type, rotation=furn.rotation
                        )
                        
                        # Check overlap with other furniture
                        if not self.check_overlap(test_furn, 
                            [f for f in self.placed_furniture if f.id != furn.id]):
                            
                            # Test score improvement
                            test_layout = [f if f.id != furn.id else test_furn 
                                         for f in self.placed_furniture]
                            test_score = scorer.calculate_layout_score(test_layout)
                            
                            if test_score > current_score:
                                furn.x, furn.y = new_x, new_y
                                current_score = test_score
                                improved = True
                                self.log(f"[POLISH] Moved {furn.type} ({furn.id}): score {current_score:.2f}")
                                break
                
                if improved:
                    break
                
                # Try rotation (90° increments) - only if furniture fits when rotated
                for rot_delta in [90, 180, 270]:
                    new_rot = (furn.rotation + rot_delta) % 360
                    
                    # Check if rotated dimensions fit
                    if new_rot in [90, 270]:
                        # Swapped dimensions
                        rot_width, rot_height = furn.height, furn.width
                    else:
                        rot_width, rot_height = furn.width, furn.height
                    
                    if (furn.x + rot_width <= self.room_config["room_width"] and
                        furn.y + rot_height <= self.room_config["room_height"]):
                        
                        test_furn = Furniture(
                            id=furn.id, x=furn.x, y=furn.y,
                            width=rot_width, height=rot_height,
                            type=furn.type, rotation=new_rot
                        )
                        
                        if not self.check_overlap(test_furn,
                            [f for f in self.placed_furniture if f.id != furn.id]):
                            
                            test_layout = [f if f.id != furn.id else test_furn 
                                         for f in self.placed_furniture]
                            test_score = scorer.calculate_layout_score(test_layout)
                            
                            if test_score > current_score:
                                furn.rotation = new_rot
                                furn.width, furn.height = rot_width, rot_height
                                current_score = test_score
                                improved = True
                                self.log(f"[POLISH] Rotated {furn.type} ({furn.id}): score {current_score:.2f}")
                                break
                
                if improved:
                    break
        
        self.log(f"[POLISH] Finished after {iterations} iterations (final score: {current_score:.2f})")
        return self.placed_furniture
