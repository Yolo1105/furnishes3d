import numpy as np
from typing import List, Tuple
from core.furniture import Furniture
from core.room import Room
from core.config_loader import ConfigLoader

import os
import json

# Dynamically load all furniture types from the rules config
with open(os.path.join(os.path.dirname(__file__), "../configs/furniture_rules.json"), "r") as f:
    furniture_rules = json.load(f)
furniture_types = list(furniture_rules.keys())


MAX_FURNITURE = 12
TYPE_VEC_LEN = len(furniture_types)

def encode_furniture(f: Furniture, mark_fallback: bool = False):
    """
    Encode a single Furniture object as a vector:
    [x, y, width, height, rotation/360.0 or -1.0 if fallback] + one-hot(type)
    """
    vec = [
        f.x,
        f.y,
        f.width,
        f.height,
        -1.0 if mark_fallback else f.rotation / 360.0
    ]
    one_hot = [0] * TYPE_VEC_LEN
    if f.type in furniture_types:
        one_hot[furniture_types.index(f.type)] = 1
    return vec + one_hot

def encode_fallback_state(room: Room, furniture_list: List[Furniture]) -> np.ndarray:
    """
    编码 fallback 布局为固定长度的向量。
    每件家具编码为 [x, y, w, h, type_id, rot]
    最多支持 N 件家具，不足补零
    """
    max_furniture = 20
    feature_dim = 6  # x, y, w, h, type_id, rot

    vec = np.zeros((max_furniture, feature_dim), dtype=np.float32)

    type_map = {f.type: idx for idx, f in enumerate(furniture_list)}  # 动态构建 type 编码
    for i, f in enumerate(furniture_list[:max_furniture]):
        vec[i, 0] = f.x
        vec[i, 1] = f.y
        vec[i, 2] = f.width
        vec[i, 3] = f.height
        vec[i, 4] = type_map[f.type]
        vec[i, 5] = f.rotation

    return vec

def encode_layout_state(room: Room, furniture_list: List[Furniture], current_index: int):
    """
    Encode layout state into a fixed-length vector for PPO.
    Output shape: (MAX_FURNITURE * feature_len,)
    """
    feature_vecs = []
    placed = furniture_list[:current_index]
    current = furniture_list[current_index] if current_index < len(furniture_list) else None

    for f in placed:
        vec = encode_furniture(f)
        normed = [x / room.width if i % 2 == 0 else x / room.height for i, x in enumerate(vec[:4])]
        feature_vecs.append(normed + vec[4:])

    while len(feature_vecs) < MAX_FURNITURE - 1:
        feature_vecs.append([0] * (5 + TYPE_VEC_LEN))

    if current:
        current_vec = encode_furniture(current)
        normed = [x / room.width if i % 2 == 0 else x / room.height for i, x in enumerate(current_vec[:4])]
        current_vec = normed + current_vec[4:]
    else:
        current_vec = [0] * (5 + TYPE_VEC_LEN)

    feature_vecs.append(current_vec)

    flat = [x for vec in feature_vecs for x in vec]
    return np.array(flat, dtype=np.float32)

def encode_layout_as_graph(furniture_list: List[Furniture]) -> Tuple[np.ndarray, np.ndarray]:
    """
    GNN 图结构编码：
    - 节点：每件家具的位置 + 尺寸 + 类型（same as encode_furniture）
    - 边：简单基于距离连接（半径阈值连接图）
    返回 node_features: [N, D]，edge_index: [2, E]
    """
    nodes = []
    edges = []
    for i, f in enumerate(furniture_list):
        features = encode_furniture(f)
        nodes.append(features)

        for j, f2 in enumerate(furniture_list):
            if i != j:
                dx = f.x - f2.x
                dy = f.y - f2.y
                dist_sq = dx * dx + dy * dy
                if dist_sq <= 16.0:  # 距离小于 4 米
                    edges.append((i, j))

    node_array = np.array(nodes, dtype=np.float32)
    edge_index = np.array(edges, dtype=np.int64).T
    return node_array, edge_index

def print_encoded_state(encoded_vec: np.ndarray, mark_fallback=False):
    """
    辅助调试：打印每件家具的编码段，带 fallback 标志支持
    """
    vec_len = 5 + TYPE_VEC_LEN
    print(f"📦 编码向量拆解 (MAX={MAX_FURNITURE}):")
    for i in range(MAX_FURNITURE):
        base = i * vec_len
        segment = encoded_vec[base: base + vec_len]
        if any(segment):
            fallback_flag = "🟡 fallback" if mark_fallback and segment[4] == -1.0 else ""
            print(f"[{i}] {segment} {fallback_flag}")

def force_place_furniture(
    furniture_list: List[Furniture],
    new_item: Furniture,
    allow_overlap: bool = False
) -> Tuple[bool, str]:
    """
    尝试在软约束下插入家具：
    - allow_overlap = True 表示跳过重叠检查
    - 无论 is_reachable 与否都强行插入
    返回：是否插入成功，以及失败原因
    """
    # 如果不允许重叠，先检查重叠
    if not allow_overlap:
        for existing in furniture_list:
            if (
                new_item.x < existing.x + existing.width and
                new_item.x + new_item.width > existing.x and
                new_item.y < existing.y + existing.height and
                new_item.y + new_item.height > existing.y
            ):
                return False, "overlap"

    # 强行添加
    furniture_list.append(new_item)
    return True, "forced"
