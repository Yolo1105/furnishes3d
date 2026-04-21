import math
import yaml
import json
from typing import Union
from evaluation.pathfinder import DynamicPathFinder
from common.geom_rect import distance_point_to_rect, rect_center

class RuleIntegratedScorer:
    """
    DEPRECATED: Use LayoutQualityScorer from evaluation.layout_quality instead.
    This class is kept for backward compatibility only.
    """
    def __init__(self, room_config):
        self.room_config = room_config
        self.path_finder = DynamicPathFinder(room_config)
        self.weights = room_config.get("scoring_weights", {
            "bed_window_proximity": 1.0,
            "chair_table_proximity": 1.0,
            "furniture_spacing": 1.0,
            "door_accessibility": 1.0,
            "alignment": 1.0,
            "space_utilization": 1.0
        })

    def calculate_dynamic_score(self, layout):
        """返回多个子项组成的得分结构体"""
        return {
            'comfort': self._comfort_score(layout),
            'accessibility': self._accessibility_score(layout),
            'space_utilization': self._space_utilization(layout),
            'total': self._total_score(layout)
        }

    def calculate_layout_score(self, layout):
        """仅返回单一总得分（GA、PPO 用）"""
        return self._total_score(layout)

    # --------------------------
    # 以下是所有评分子项的独立实现
    # --------------------------

    def _comfort_score(self, layout):
        """床靠窗评分 - 使用矩形边缘距离"""
        score = 0
        windows = self.room_config.get("windows", [])
        for item in layout:
            if hasattr(item, 'type') and isinstance(item.type, str) and item.type.lower() == "bed":
                # 使用床的中心点
                bed_center_x = item.x + item.width / 2
                bed_center_y = item.y + item.height / 2
                
                if windows:
                    # 将窗口作为矩形处理 [x, y, w, h]
                    for window in windows:
                        if isinstance(window, (list, tuple)) and len(window) >= 4:
                            window_rect = tuple(window[:4])
                            # 使用边缘距离而不是中心距离
                            dist = distance_point_to_rect(bed_center_x, bed_center_y, window_rect)
                            score += self.weights["bed_window_proximity"] * max(0, 10 - dist)
                        elif isinstance(window, (list, tuple)) and len(window) == 2:
                            # 向后兼容：点格式
                            wx, wy = window[0], window[1]
                            dist = math.sqrt((bed_center_x - wx)**2 + (bed_center_y - wy)**2)
                            score += self.weights["bed_window_proximity"] * max(0, 10 - dist)
        return score

    def _accessibility_score(self, layout):
        """门可达性评分"""
        self.path_finder.update_layout(layout)
        score = 0
        doors = self.room_config.get("doors", [])
        if not doors:
            return 10 * self.weights["door_accessibility"]

        room_center = (
            self.room_config.get("room_width", 10) / 2,
            self.room_config.get("room_height", 10) / 2
        )
        for door in doors:
            door_center = (door[0] + door[2]/2, door[1] + door[3]/2)
            if self.path_finder.find_path(door_center, room_center):
                score += 10
            else:
                score -= 20
        return max(0, score) * self.weights["door_accessibility"]

    def _space_utilization(self, layout):
        if not layout:
            return 0

        used_area = sum(item.width * item.height for item in layout if hasattr(item, 'width') and hasattr(item, 'height'))
        total_area = self.room_config.get("room_width", 10) * self.room_config.get("room_height", 10)
        if total_area == 0:
            return 0

        util_score = (used_area / total_area) * 100
        return util_score * self.weights.get("space_utilization", 1.0)

    def _furniture_spacing_score(self, layout):
        score = 0
        for i in range(len(layout)):
            for j in range(i + 1, len(layout)):
                if hasattr(layout[i], 'x') and hasattr(layout[i], 'y') and hasattr(layout[j], 'x') and hasattr(layout[j], 'y'):
                    x1, y1 = layout[i].x, layout[i].y
                    x2, y2 = layout[j].x, layout[j].y
                    distance = math.sqrt((x1 - x2)**2 + (y1 - y2)**2)
                    if distance < 1.0:
                        score += self.weights.get("furniture_spacing", 1.0) * (distance - 1.0)
        return score

    def _alignment_score(self, layout):
        score = 0
        for item in layout:
            if hasattr(item, 'x') and hasattr(item, 'y'):
                if abs(item.x - round(item.x)) < 0.2:
                    score += self.weights.get("alignment", 1.0)
                if abs(item.y - round(item.y)) < 0.2:
                    score += self.weights.get("alignment", 1.0)
        return score

    def _total_score(self, layout):
        return (
            self._comfort_score(layout) * 0.4 +
            self._accessibility_score(layout) * 0.4 +
            self._space_utilization(layout) * 0.2 +
            self._furniture_spacing_score(layout) +
            self._alignment_score(layout)
        )


class MultiObjectiveScorer:
    @staticmethod
    def calculate(layout, room):
        scorer = RuleIntegratedScorer(room.config if hasattr(room, 'config') else {})
        return scorer.calculate_layout_score(layout)

    @staticmethod
    def comfort_score(layout, room):
        scorer = RuleIntegratedScorer(room.config if hasattr(room, 'config') else {})
        return scorer._comfort_score(layout)

    @staticmethod
    def space_utilization_score(layout, room):
        scorer = RuleIntegratedScorer(room.config if hasattr(room, 'config') else {})
        return scorer._space_utilization(layout)

    @staticmethod
    def aesthetic_score(layout, room):
        if not layout:
            return 0

        symmetry_score = 0
        room_center_x = room.width / 2 if hasattr(room, 'width') else 5
        for item in layout:
            if hasattr(item, 'x') and hasattr(item, 'width'):
                if abs(item.x + item.width / 2 - room_center_x) < 0.5:
                    symmetry_score += 1
        symmetry_score = (symmetry_score / len(layout)) * 50

        alignment_score = 0
        for item in layout:
            if hasattr(item, 'x') and hasattr(item, 'y'):
                if abs(item.x - round(item.x)) < 0.1 or abs(item.y - round(item.y)) < 0.1:
                    alignment_score += 1
        alignment_score = (alignment_score / len(layout)) * 50

        return symmetry_score + alignment_score


# ✅ 通用外部调用接口（用于 PPO / GA / debug）
def evaluate_layout_from_file(
    layout,
    room_config_path: str = "configs/room_config.json",
    return_details: bool = False
) -> Union[float, dict]:
    """
    外部一键评估 layout，总得分或详细项（动态加载 room_config）
    """
    with open(room_config_path, 'r') as f:
        room_config = json.load(f)

    scorer = RuleIntegratedScorer(room_config)

    if return_details:
        return scorer.calculate_dynamic_score(layout)
    return scorer.calculate_layout_score(layout)
