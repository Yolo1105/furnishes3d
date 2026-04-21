import math

def compute_layout_metrics(layout, room_width, room_height):
    """
    计算布局的一些基本评分指标:
    - density: 家具所占面积 / 房间面积
    - balance: 家具中心点分布均匀程度（越集中越高）
    - type_diversity: 家具种类数
    - average_spacing: 家具之间的平均距离
    """
    if not layout:
        return {}

    total_area = room_width * room_height
    furniture_area = sum(f["width"] * f["height"] for f in layout)
    density = furniture_area / total_area

    centers = [(f["x"] + f["width"] / 2, f["y"] + f["height"] / 2) for f in layout]
    n = len(centers)

    avg_x = sum(x for x, _ in centers) / n
    avg_y = sum(y for _, y in centers) / n
    spread = sum(math.hypot(x - avg_x, y - avg_y) for x, y in centers) / n
    balance = 1 / (1 + spread)

    unique_types = set(f["type"] for f in layout)
    type_diversity = len(unique_types)

    # average pairwise distance
    spacing_sum = 0
    pair_count = 0
    for i in range(n):
        for j in range(i + 1, n):
            spacing_sum += math.hypot(
                centers[i][0] - centers[j][0],
                centers[i][1] - centers[j][1]
            )
            pair_count += 1
    average_spacing = spacing_sum / pair_count if pair_count > 0 else 0

    return {
        "furniture_count": n,
        "density": round(density, 3),
        "balance": round(balance, 3),
        "type_diversity": type_diversity,
        "avg_spacing": round(average_spacing, 2),
    }
