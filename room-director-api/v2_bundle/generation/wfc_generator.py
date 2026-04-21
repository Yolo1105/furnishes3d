from typing import List, Tuple, Dict
import numpy as np
from core.furniture import FurnitureSpec
import random
from common.geom_rect import distance_point_to_rect, distance_rect_to_rect


def generate_candidate_positions(spec: FurnitureSpec, room_config: dict) -> List[Tuple[float, float]]:
    """
    为单个家具生成所有合法候选放置位置（左下角坐标）
    包含墙体贴合、门区避让等硬约束（hard constraint）
    """
    candidates = []
    doors = room_config.get("doors", [])
    room_w, room_h = room_config["room_width"], room_config["room_height"]
    grid_size = room_config.get("grid_size", 1)

    for x in np.arange(0, room_w - spec.width + 0.01, grid_size):
        for y in np.arange(0, room_h - spec.height + 0.01, grid_size):
            # 规则1：必须贴墙
            near_wall = (
                abs(x) < 0.1 or
                abs(x + spec.width - room_w) < 0.1 or
                abs(y) < 0.1 or
                abs(y + spec.height - room_h) < 0.1
            )
            if spec.must_touch_wall and not near_wall:
                continue

            # 规则2：不能阻挡门
            in_door_zone = False
            for door in doors:
                if len(door) == 4:
                    door_x, door_y, door_w, door_h = door
                    if (
                        x < door_x + door_w and
                        x + spec.width > door_x and
                        y < door_y + door_h and
                        y + spec.height > door_y
                    ):
                        in_door_zone = True
                        break

            if spec.avoid_door_zone and in_door_zone:
                continue

            for rot in [0, 90, 180, 270]:
                candidates.append((round(x, 2), round(y, 2), rot))
    print("[DEBUG] candidate loop room size:", room_w, room_h, "door count:", len(doors))

    return candidates

def entropy_sort_candidates(candidates, placed_furniture, room_config, furniture_spec):
    """
    Sorts candidates based on entropy (i.e., how many possible furniture types could be placed in this cell).
    Lower entropy (more constrained) → higher priority.
    """
    def compute_entropy(x, y):
        # 简单示例：与已有家具距离越近，剩余空间越小 → entropy 越低
        min_dist = min(
            (abs(x - furn.x) + abs(y - furn.y)) for furn in placed_furniture
        ) if placed_furniture else 1000
        return min_dist  # 可拓展为更复杂的自由度估计

    enriched = []
    for x, y, rot in candidates:
        entropy = compute_entropy(x, y)
        enriched.append(((x, y, rot), entropy))

    enriched.sort(key=lambda item: item[1])  # 低 entropy → 优先
    return [pos for pos, _ in enriched]

def generate_candidate_positions_with_rotation(
    furniture_width: float,
    furniture_height: float,
    room_width: float,
    room_height: float,
    grid_sizes: List[float] = [1.0],
    rotation_angles: List[int] = [0],
) -> List[Tuple[float, float, int]]:
    candidates = []

    for grid_size in grid_sizes:
        for rot in rotation_angles:
            # 旋转后宽高（简单处理：仅支持 0, 90, 180, 270）
            if rot in [90, 270]:
                w, h = furniture_height, furniture_width
            else:
                w, h = furniture_width, furniture_height

            x_range = int((room_width - w) / grid_size) + 1
            y_range = int((room_height - h) / grid_size) + 1

            for xi in range(x_range):
                for yi in range(y_range):
                    x = round(xi * grid_size, 3)
                    y = round(yi * grid_size, 3)
                    candidates.append((x, y, rot))

    return candidates

def penalize_candidates(
    candidates: List[Tuple[float, float, int]],  # ✅ 改成三元组
    spec: FurnitureSpec,
    room_config: dict,
    constraints: dict
) -> List[Tuple[float, float, int]]:
    if not candidates:
        return []

    penalty_map = {}
    windows = room_config.get("windows", [])
    doors = room_config.get("doors", [])
    avoid_window = constraints.get("avoid_window", False)
    avoid_door = constraints.get("avoid_door", False)

    for pos in candidates:
        x, y, rot = pos  # ✅ 正确解包
        # 计算家具的矩形（考虑旋转）
        if rot in [90, 270]:
            furn_w, furn_h = spec.height, spec.width
        else:
            furn_w, furn_h = spec.width, spec.height
        furn_rect = (x, y, furn_w, furn_h)
        furn_center_x = x + furn_w / 2
        furn_center_y = y + furn_h / 2
        penalty = 0

        if avoid_window:
            for win in windows:
                # Handle rectangle format [x, y, w, h]
                if isinstance(win, (list, tuple)) and len(win) >= 4:
                    window_rect = tuple(win[:4])
                    # 使用矩形到矩形的边缘距离（更准确）
                    dist = distance_rect_to_rect(furn_rect, window_rect)
                    # 如果重叠，给予高惩罚
                    if dist == 0:
                        penalty += 20
                    else:
                        penalty += max(0, 5 - dist)
                elif isinstance(win, (list, tuple)) and len(win) == 2:
                    # 向后兼容：点格式，使用点到矩形距离
                    wx, wy = win[0], win[1]
                    dist = distance_point_to_rect(furn_center_x, furn_center_y, (wx, wy, 0.1, 0.1))
                    penalty += max(0, 5 - dist)
                elif isinstance(win, dict):
                    wx, wy = win.get("x", 0), win.get("y", 0)
                    dist = distance_point_to_rect(furn_center_x, furn_center_y, (wx, wy, 0.1, 0.1))
                    penalty += max(0, 5 - dist)
                else:
                    continue

        if avoid_door:
            for door in doors:
                # Handle rectangle format [x, y, w, h]
                if isinstance(door, (list, tuple)) and len(door) >= 4:
                    door_rect = tuple(door[:4])
                    # 使用矩形到矩形的边缘距离（更准确）
                    dist = distance_rect_to_rect(furn_rect, door_rect)
                    # 如果重叠，给予高惩罚
                    if dist == 0:
                        penalty += 20
                    else:
                        penalty += max(0, 5 - dist)
                elif isinstance(door, (list, tuple)) and len(door) == 2:
                    # 向后兼容：点格式
                    dx, dy = door[0], door[1]
                    dist = distance_point_to_rect(furn_center_x, furn_center_y, (dx, dy, 0.1, 0.1))
                    penalty += max(0, 5 - dist)
                else:
                    continue

        penalty_map[pos] = penalty

    return sorted(candidates, key=lambda p: penalty_map.get(p, 0))


def generate_all_candidates(furniture_list: List[FurnitureSpec], room_config: dict) -> Dict[str, List[Tuple[float, float]]]:
    """
    为所有家具生成候选放置点
    返回 dict: {furniture_name -> [(x, y), ...]}
    """
    print("[DEBUG] room width / height:", room_config["room_width"], room_config["room_height"])
    print("[DEBUG] doors:", room_config.get("doors", []))

    return {
        spec.name: generate_candidate_positions(spec, room_config)
        for spec in furniture_list
    }


class WFCGenerator:
    """
    （旧）演示用的基本随机生成器。
    不推荐在实际系统中使用，仅供测试和可视化。
    """
    def __init__(self, room_config, furniture_specs):
        self.room_config = room_config
        self.furniture_specs = furniture_specs

    def generate(self):
        all_candidates = generate_all_candidates(self.furniture_specs, self.room_config)

        placed = []
        for spec in self.furniture_specs:
            candidates = all_candidates.get(spec.name, [])
            pos = random.choice(candidates) if candidates else (0.0, 0.0)
            placed.append({
                "name": spec.name,
                "x": pos[0],
                "y": pos[1],
                "width": spec.width,
                "height": spec.height,
                "type": spec.name
            })

        return placed
