# 每个家具的邻接规则定义
TILE_ADJACENCY_RULES = {
    "sofa":     {"allowed_neighbors": ["coffee_table", "tv"]},
    "bed":      {"allowed_neighbors": ["nightstand"]},
    "tv":       {"allowed_neighbors": ["sofa"]},
    "desk":     {"allowed_neighbors": ["chair"]},
    "chair":    {"allowed_neighbors": ["desk"]},
    "fridge":   {"allowed_neighbors": []},  # fridge 不应该有任何邻接家具
    "toilet":   {"allowed_neighbors": []},  # 独立物体
    "coffee_table": {"allowed_neighbors": ["sofa"]},
    "nightstand":   {"allowed_neighbors": ["bed"]},
}

def get_rules_for(f_type: str) -> dict:
    return TILE_ADJACENCY_RULES.get(f_type, {})