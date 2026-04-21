# generation/zone_wfc.py
# ------------------------------------------------------------
from __future__ import annotations

import numpy as np
from itertools import product
from random import choice
from typing import Tuple, Literal, Dict, Set

from core.config_loader import ConfigLoader
from core import constants   # 读取 GRID_SIZE

# ---- 基础 Zone 定义 --------------------------------------------------------
Zone = Literal["SLEEP", "WORK", "STORAGE", "PASSAGE"]

ZONE_TYPES: tuple[Zone, ...] = ("SLEEP", "WORK", "STORAGE", "PASSAGE")

# 任意 Zone 可以邻接自身或 PASSAGE；PASSAGE 可邻接全部
def _make_rules() -> Dict[Zone, Dict[str, Set[Zone]]]:
    dirs = ("U", "D", "L", "R")
    rules = {z: {d: set(ZONE_TYPES) for d in dirs} for z in ZONE_TYPES}
    for z in ("SLEEP", "WORK", "STORAGE"):
        for d in dirs:
            rules[z][d] = {z, "PASSAGE"}
    return rules

RULES = _make_rules()


class ZoneWFC:
    """
    Very-coarse Wave-Function-Collapse to partition a room into functional
    regions.  网格大小 = constants.GRID_SIZE（默认为 0.5 m）。

    run() 返回:
        zone_map : Gy×Gx int32   —— 每格的 Zone 编号
        prob_map : Gy×Gx float32 —— 0~1 概率，供 Anchor-Sequential 打分
    """

    _ZONE_PROB = {                 # 用于生成初始概率图
        "PASSAGE": 0.8,
        "SLEEP":   0.6,
        "WORK":    0.6,
        "STORAGE": 0.4,
    }

    def __init__(self,
                 room_wh: Tuple[float, float] | None = None,
                 grid: float | None = None) -> None:
        room_cfg = ConfigLoader.get_room_config()
        w, h = room_wh or (room_cfg["room_width"], room_cfg["room_height"])
        g = grid or constants.GRID_SIZE

        self.w, self.h, self.g = w, h, g
        self.Gx, self.Gy = int(self.w / self.g), int(self.h / self.g)

        # 每格初始持有所有可能 Zone
        self.wave: list[list[set[Zone]]] = [
            [set(ZONE_TYPES) for _ in range(self.Gx)] for _ in range(self.Gy)
        ]

    # ======================= PUBLIC API ====================================
    def run(self) -> tuple[np.ndarray, np.ndarray]:
        while not self._is_collapsed():
            y, x = self._min_entropy_cell()
            self._collapse(y, x)
            self._propagate(y, x)

        # -> 数值映射
        zone_ids = {z: i for i, z in enumerate(ZONE_TYPES)}
        zone_map = np.vectorize(lambda s: zone_ids[next(iter(s))])(self.wave)

        prob_map = np.vectorize(
            lambda z: self._ZONE_PROB[ZONE_TYPES[z]]
        )(zone_map).astype(np.float32)

        return zone_map.astype(np.int32), prob_map

    # ======================= INTERNALS =====================================
    def _collapse(self, y: int, x: int) -> None:
        """随机选定该格唯一 Zone"""
        self.wave[y][x] = {choice(tuple(self.wave[y][x]))}

    def _propagate(self, y: int, x: int) -> None:
        """邻接约束传播（经典 WFC 实现）"""
        stack: list[Tuple[int, int]] = [(y, x)]
        while stack:
            cy, cx = stack.pop()
            for dy, dx, d in ((-1, 0, "U"), (1, 0, "D"), (0, -1, "L"), (0, 1, "R")):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < self.Gy and 0 <= nx < self.Gx:
                    before = self.wave[ny][nx].copy()
                    allowed = set().union(
                        *(RULES[z][d] for z in self.wave[cy][cx])
                    )
                    self.wave[ny][nx].intersection_update(allowed)
                    if before != self.wave[ny][nx]:
                        stack.append((ny, nx))

    def _min_entropy_cell(self) -> Tuple[int, int]:
        """选取剩余可选最多但 >1 的格（熵最小）"""
        cells = [
            (len(self.wave[y][x]), y, x)
            for y, x in product(range(self.Gy), range(self.Gx))
            if len(self.wave[y][x]) > 1
        ]
        _e, y, x = min(cells)
        return y, x

    def _is_collapsed(self) -> bool:
        return all(len(c) == 1 for row in self.wave for c in row)
