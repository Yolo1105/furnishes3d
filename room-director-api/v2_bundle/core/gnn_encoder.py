import numpy as np
import torch

def get_zone(furniture, room):
    """
    Returns the zone type string (e.g., 'living', 'bedroom') the furniture is in.
    """
    for zone in room.config.get("zones", []):
        if zone["x1"] <= furniture.x <= zone["x2"] and zone["y1"] <= furniture.y <= zone["y2"]:
            return zone["type"]
    return "none"

def build_graph_from_layout(furniture_list, room, proximity_threshold=3.0):
    """
    Convert furniture layout into GNN-compatible graph.

    Args:
        furniture_list: List of Furniture objects
        room: Room object (must include width, height, config)
        proximity_threshold: max euclidean distance to add edge

    Returns:
        dict:
            - node_features: torch.FloatTensor [N, F]
            - edge_index: torch.LongTensor [2, E]
    """

    node_features = []
    edge_index = []

    zone_type_to_idx = {}
    next_zone_idx = 0

    # === Node features ===
    for f in furniture_list:
        # Zone embedding (crude categorical index)
        zone = get_zone(f, room)
        if zone not in zone_type_to_idx:
            zone_type_to_idx[zone] = next_zone_idx
            next_zone_idx += 1
        zone_idx = zone_type_to_idx[zone]

        feature = [
            f.x / room.width,                   # normalized x
            f.y / room.height,                  # normalized y
            f.rotation / 360.0,                 # normalized rotation
            float(hash(f.type) % 100) / 100.0,  # crude furniture type embedding
            zone_idx / 5.0                      # crude zone embedding
        ]
        node_features.append(feature)

    node_features = torch.tensor(node_features, dtype=torch.float32)

    # === Edge construction ===
    num_nodes = len(furniture_list)
    for i in range(num_nodes):
        for j in range(i + 1, num_nodes):
            fi, fj = furniture_list[i], furniture_list[j]
            dx, dy = fi.x - fj.x, fi.y - fj.y
            dist = (dx ** 2 + dy ** 2) ** 0.5

            same_zone = get_zone(fi, room) == get_zone(fj, room)
            if dist < proximity_threshold or same_zone:
                edge_index.append([i, j])
                edge_index.append([j, i])

    if edge_index:
        edge_index = torch.tensor(edge_index, dtype=torch.long).t().contiguous()
    else:
        edge_index = torch.empty((2, 0), dtype=torch.long)

    return {
        "node_features": node_features,  # [N, 5]
        "edge_index": edge_index         # [2, E]
    }
