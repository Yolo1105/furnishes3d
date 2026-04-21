import math
from colormath.color_conversions import convert_color
from colormath.color_objects import LabColor, sRGBColor
from colormath.color_diff import delta_e_cie2000
from input_validation import validate_user_preferences
from color_processing import find_closest_color

def color_distance(color1, color2):
    """
    计算颜色的欧几里得距离（ΔE）。
    支持 LabColor 格式。
    """
    if isinstance(color1, LabColor):
        color1 = (color1.lab_l, color1.lab_a, color1.lab_b)
    if isinstance(color2, LabColor):
        color2 = (color2.lab_l, color2.lab_a, color2.lab_b)

    return math.sqrt(sum((c1 - c2) ** 2 for c1, c2 in zip(color1, color2)))

def preprocess_furniture_data(furniture_data):
    """
    数据清洗与标准化。
    - 确保颜色表示统一为 LabColor。
    - 计算每件家具的亮度和黑白灰比例。
    """
    standardized_data = []
    for item in furniture_data:
        if 'color' in item and isinstance(item['color'], tuple):
            rgb = item['color']
            srgb_color = sRGBColor(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
            lab_color = convert_color(srgb_color, LabColor)
            item['lab_color'] = lab_color
            item['lightness'] = lab_color.lab_l
            item['bw_ratio'] = calculate_black_white_gray_ratio([rgb])
        else:
            item['lab_color'] = None  
            item['lightness'] = None
            item['bw_ratio'] = None
        standardized_data.append(item)
    return standardized_data

def calculate_lightness(rgb):
    """计算 RGB 颜色的明亮度（L 值）。"""
    srgb = sRGBColor(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
    lab = convert_color(srgb, LabColor)
    return lab.lab_l

def calculate_black_white_gray_ratio(image_data):
    """
    计算黑白灰像素比例。
    输入为一个包含像素 RGB 值的列表。
    返回黑、白、灰像素的比例。
    """
    black_count = 0
    white_count = 0
    gray_count = 0
    total_pixels = len(image_data)

    for rgb in image_data:
        r, g, b = rgb
        gray_value = (r + g + b) / 3
        if gray_value < 50:
            black_count += 1
        elif gray_value > 200:
            white_count += 1
        elif abs(r - g) < 10 and abs(g - b) < 10:
            gray_count += 1

    return {
        "black_ratio": black_count / total_pixels,
        "white_ratio": white_count / total_pixels,
        "gray_ratio": gray_count / total_pixels,
    }

def recommend_with_fallback(furniture_data, target_color, budget, fallback_rgb_ranges):
    """
    推荐逻辑，支持颜色、亮度、价格和黑白灰比例的多层回退。
    """
    recommendations = []
    for item in furniture_data:
        if item['lab_color'] is None:
            continue

        delta_e = delta_e_cie2000(item['lab_color'], target_color)
        if delta_e <= 20:
            recommendations.append(item)

    if not recommendations:
        fallback_items = [
            item for item in furniture_data
            if item['lightness'] is not None and budget[0] <= item['price'] <= budget[1]
        ]
        recommendations = sorted(
            fallback_items, key=lambda x: abs(x['lightness'] - target_color.lab_l)
        )[:5]

    if not recommendations:
        fallback_items = [
            item for item in furniture_data if item['bw_ratio'] is not None
        ]
        recommendations = sorted(
            fallback_items, key=lambda x: abs(x['bw_ratio']['gray_ratio'] - 0.5)
        )[:5]

    if not recommendations:
        closest_color = find_closest_color(target_color, fallback_rgb_ranges)
        recommendations = [{
            "name": "Fallback",
            "lab_color": closest_color['lab_color'],
            "price": 0
        }]
    return recommendations

def validate_scores(scores):
    """
    验证得分计算的正确性，输出亮度和颜色比例分值的独立统计。

    参数：
        scores: 综合评分的结果列表。

    返回：
        各分值的统计结果。
    """
    lightness_scores = [score['lightness_score'] for score in scores]
    color_scores = [score['color_score'] for score in scores]
    price_scores = [score['price_score'] for score in scores]
    bw_ratio_scores = [score['proportion_score'] for score in scores]

    return {
        "lightness": {
            "max": max(lightness_scores, default=0),
            "min": min(lightness_scores, default=0),
            "average": sum(lightness_scores) / len(lightness_scores) if lightness_scores else 0
        },
        "color": {
            "max": max(color_scores, default=0),
            "min": min(color_scores, default=0),
            "average": sum(color_scores) / len(color_scores) if color_scores else 0
        },
        "price": {
            "max": max(price_scores, default=0),
            "min": min(price_scores, default=0),
            "average": sum(price_scores) / len(price_scores) if price_scores else 0
        },
        "proportion": {
            "max": max(bw_ratio_scores, default=0),
            "min": min(bw_ratio_scores, default=0),
            "average": sum(bw_ratio_scores) / len(bw_ratio_scores) if bw_ratio_scores else 0
        }
    }

def adjust_weights(target_color, budget, user_preferences):
    """
    动态调整推荐权重，结合预算范围、目标颜色亮度和用户优先级。

    参数:
    - budget: Tuple，表示预算范围 (min_budget, max_budget)。
    - target_color: LabColor，目标颜色。
    - user_preferences: Dict，用户偏好设置，可能包括 "color_priority", "budget_priority", 或 "brightness_priority"。

    返回:
    - List[float]: 动态调整后的权重 [颜色权重, 价格权重, 用户满意度权重]。
    """
    
    validate_user_preferences(user_preferences)

    
    budget_range = budget[1] - budget[0]

    
    if user_preferences.get("color_priority"):
        return [0.6, 0.3, 0.1]  
    if user_preferences.get("budget_priority"):
        return [0.3, 0.6, 0.1]  
    if user_preferences.get("brightness_priority"):
        return [0.3, 0.3, 0.4]  
    if user_preferences.get("darkness_priority"):
        return [0.3, 0.3, 0.4]  

    
    if budget_range < 500:  
        return [0.2, 0.6, 0.2]  
    elif abs(target_color.lab_l - 50) > 30:  
        return [0.5, 0.3, 0.2]  

    
    return [0.7, 0.3, 0]

def calculate_combined_score(
    furniture_data, target_params, weights, top_n=None
):
    """
    综合评分函数。
    S = w_lightness * S亮度 + w_color * S颜色 + w_price * S价格 + w_bw_ratio * S黑白灰比例。

    参数：
        furniture_data: 家具数据列表。
        target_params: 目标参数，包括目标颜色、预算、亮度目标和颜色比例目标。
        weights: 权重字典，包括亮度、颜色、价格和黑白灰比例的权重。
        top_n: 返回的排名前 N 名家具（可选）。

    返回：
        综合评分排名的家具列表。
    """
    scores = []
    budget_mid = sum(target_params['budget']) / 2
    budget_range = target_params['budget'][1] - target_params['budget'][0]

    for item in furniture_data:
        if 'lab_color' not in item or item['lab_color'] is None:
            continue

        
        delta_e = color_distance(item['lab_color'], target_params['target_color'])
        color_score = 1 / (1 + delta_e)

        
        price_score = max(0, 1 - abs(item['price'] - budget_mid) / budget_range)

        
        lightness_score = 0
        if 'lightness' in item:
            lightness_score = 1 / (1 + abs(item['lightness'] - target_params['brightness_target']))

        
        proportion_score = 0
        if 'bw_ratio' in item:
            target_proportion = target_params['proportion_target']
            proportion_score = 1 / (1 + abs(item['bw_ratio']['gray_ratio'] - target_proportion))

        
        combined_score = (
            weights['lightness'] * lightness_score +
            weights['color'] * color_score +
            weights['price'] * price_score +
            weights['bw_ratio'] * proportion_score
        )

        scores.append({
            "name": item.get('name', 'Unknown'),
            "lightness_score": lightness_score,
            "proportion_score": proportion_score,
            "color_score": color_score,
            "price_score": price_score,
            "combined_score": combined_score,
            "item": item
        })

    sorted_scores = sorted(scores, key=lambda x: x['combined_score'], reverse=True)

    if top_n:
        return sorted_scores[:top_n]
    return sorted_scores

def adjust_color_brightness_and_proportion(furniture_data, brightness_target, proportion_target):
    """
    调整家具的亮度和颜色比例以更接近目标。

    参数：
        furniture_data: 家具数据列表。
        brightness_target: 目标亮度。
        proportion_target: 目标颜色比例。

    返回：
        调整后的家具数据。
    """
    adjusted_data = []
    for item in furniture_data:
        if 'lab_color' in item and item['lab_color'] is not None:
            delta_brightness = abs(item['lightness'] - brightness_target)
            delta_proportion = abs(item['bw_ratio']['gray_ratio'] - proportion_target)
            adjusted_score = 1 / (1 + delta_brightness + delta_proportion)
            item['adjusted_score'] = adjusted_score
            adjusted_data.append(item)

    return sorted(adjusted_data, key=lambda x: x['adjusted_score'], reverse=True)
