import random
from typing import List, Dict

class WFCTile:
    def __init__(self, x: int, y: int, options: List[str]):
        self.x = x
        self.y = y
        self.options = options  # 可选家具类型
        self.collapsed = False

    def collapse(self, choice: str = None) -> str:
        if self.collapsed:
            return self.options[0]  # 已塌缩则直接返回唯一选项

        if choice is None:
            choice = random.choice(self.options)

        self.options = [choice]
        self.collapsed = True
        return choice

    def __repr__(self):
        return f"Tile({self.x}, {self.y}, {' | '.join(self.options)})"


class WFCGrid:
    def __init__(self, width: int, height: int, valid_types: List[str]):
        self.width = width
        self.height = height
        self.grid: List[List[WFCTile]] = [
            [WFCTile(x, y, valid_types.copy()) for y in range(height)]
            for x in range(width)
        ]

    def get_tile(self, x: int, y: int) -> WFCTile:
        return self.grid[x][y]

    def get_least_entropy_tile(self) -> WFCTile | None:
        candidates = [
            tile for row in self.grid for tile in row
            if not tile.collapsed and len(tile.options) > 0
        ]
        return min(candidates, key=lambda t: len(t.options)) if candidates else None

    def propagate(self, x: int, y: int, tileset_rules: Dict[str, Dict[str, List[str]]]):
        """
        用于 WFC 推理的传播函数。
        当 tile[x][y] collapse 后，根据 tileset_rules 限制其邻居的合法选项。
        """
        tile = self.get_tile(x, y)
        if not tile.collapsed:
            return

        chosen_type = tile.options[0]
        neighbors = self._get_neighbors(x, y)

        for nx, ny in neighbors:
            neighbor_tile = self.get_tile(nx, ny)
            if neighbor_tile.collapsed:
                continue

            allowed = tileset_rules.get(chosen_type, {}).get(self._direction(x, y, nx, ny), [])

            # ⚠️ 保留 neighbor 原有 options 中仍被允许的那部分
            original_options = neighbor_tile.options.copy()
            neighbor_tile.options = [opt for opt in neighbor_tile.options if opt in allowed]

            if original_options != neighbor_tile.options:
                print(f"[WFC][Propagate] ({x},{y})={chosen_type} → 限制 ({nx},{ny}) from {original_options} → {neighbor_tile.options}")

            if not neighbor_tile.options:
                print(f"[WFC][⚠️ Abort] Neighbor ({nx},{ny}) 被清空 → 停止传播")
                continue

    def _get_neighbors(self, x: int, y: int) -> List[tuple[int, int]]:
        return [
            (nx, ny) for (nx, ny) in
            [(x-1, y), (x+1, y), (x, y-1), (x, y+1)]
            if 0 <= nx < self.width and 0 <= ny < self.height
        ]

    def _direction(self, x1: int, y1: int, x2: int, y2: int) -> str:
        if x2 == x1 - 1: return "left"
        if x2 == x1 + 1: return "right"
        if y2 == y1 - 1: return "up"
        if y2 == y1 + 1: return "down"
        return "unknown"
