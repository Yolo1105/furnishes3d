import math, colorsys
from colormath.color_diff import delta_e_cie2000
from colormath.color_objects import LabColor
from color_ranges import fallback_rgb_ranges
from colormath.color_objects import LabColor, sRGBColor
from colormath.color_conversions import convert_color

def preprocess_furniture_data(furniture_data):
    """
    数据清洗与标准化。
    - 确保颜色表示统一为 LabColor。
    - 计算每件家具的亮度和黑白灰比例。

    参数：
        furniture_data: 家具数据列表。

    返回：
        清洗和标准化后的家具数据列表。
    """
    standardized_data = []
    for item in furniture_data:
        if 'color' in item and isinstance(item['color'], tuple):
            try:
                rgb = item['color']
                srgb_color = sRGBColor(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
                lab_color = convert_color(srgb_color, LabColor)
                item['lab_color'] = lab_color
                item['lightness'] = lab_color.lab_l
                item['bw_ratio'] = calculate_black_white_gray_ratio([rgb])
            except Exception as e:
                print(f"Error converting color for item {item.get('name', 'Unknown')}: {e}")
                item['lab_color'] = None
        else:
            print(f"⚠️ Warning: Item '{item.get('name', 'Unknown')}' is missing color data but will not be removed.")
            item['lab_color'] = LabColor(50, 0, 0)  # Default neutral color
            item['lightness'] = 50
            item['bw_ratio'] = {"black_ratio": 0.3, "white_ratio": 0.3, "gray_ratio": 0.4}

        standardized_data.append(item)

    return standardized_data

def calculate_lightness(rgb):
    """
    计算 RGB 颜色的明亮度（L 值）。
    输入 RGB 值 (0-255)，输出 L 值 (0-100)。
    """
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
        # 转换为灰度值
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

def calculate_combined_scores(furniture_data, target_params, weights):
    """
    综合评分函数。
    
    参数：
        furniture_data: 家具数据列表。
        target_params: 目标参数，包括亮度目标和颜色比例目标。
        weights: 权重列表 [w_lightness, w_color_proportion, w_price]。

    返回：
        按综合评分排序的家具列表。
    """
    scores = []
    for item in furniture_data:
        lightness_score = 0
        proportion_score = 0

        # 计算亮度分数
        if 'lightness' in item and item['lightness'] is not None:
            target_lightness = target_params['brightness_target']
            lightness_score = 1 / (1 + abs(item['lightness'] - target_lightness))

        # 计算颜色比例分数
        if 'bw_ratio' in item and item['bw_ratio'] is not None:
            target_proportion = target_params['proportion_target']
            proportion_score = 1 / (1 + abs(item['bw_ratio']['gray_ratio'] - target_proportion))

        # 价格分数（简单实现）
        price_score = 1 / (1 + abs(item['price'] - target_params['budget_mid']))

        # 综合评分
        combined_score = (
            weights[0] * lightness_score +
            weights[1] * proportion_score +
            weights[2] * price_score
        )

        scores.append({
            "name": item.get('name', 'Unknown'),
            "lightness_score": lightness_score,
            "proportion_score": proportion_score,
            "price_score": price_score,
            "combined_score": combined_score,
            "item": item
        })

    return sorted(scores, key=lambda x: x['combined_score'], reverse=True)

def adjust_color_brightness_and_proportion(furniture_data, brightness_target, proportion_target):
    """
    Adjust furniture brightness and color proportions to align with target values.
    This function is designed for fallback contexts where simpler scoring is required.

    Parameters:
    - furniture_data: List of furniture items with 'lightness' and 'bw_ratio' fields.
    - brightness_target: Target brightness value.
    - proportion_target: Target gray proportion.

    Returns:
    - List[dict]: Adjusted furniture data with an 'adjusted_score' field.
    """
    adjusted_data = []
    for item in furniture_data:
        if 'lab_color' in item and item['lab_color'] is not None and 'bw_ratio' in item:
            delta_brightness = abs(item['lightness'] - brightness_target)
            delta_proportion = abs(item['bw_ratio']['gray_ratio'] - proportion_target)
            adjusted_score = 1 / (1 + delta_brightness + delta_proportion)
            item['adjusted_score'] = adjusted_score
            adjusted_data.append(item)

    return sorted(adjusted_data, key=lambda x: x['adjusted_score'], reverse=True)

# TODO: 更强，更好的logic
def classify_color_hsv(h, s, v):
    """
    根据 HSV 分类颜色。
    """
    if s < 0.2 and v > 0.8:
        return "Pastel"
    elif s > 0.7 and v > 0.5:
        return "Vibrant"
    elif s < 0.5 and v < 0.5:
        return "Muted"
    else:
        return "Standard"

# TODO: 更强，更好的logic
# 计算 HSV 色差
def hsv_difference(hsv1, hsv2):
    """
    计算 HSV 色差，包含色相、饱和度和明度的差异。
    """
    h_diff = min(abs(hsv1[0] - hsv2[0]), 360 - abs(hsv1[0] - hsv2[0]))
    s_diff = abs(hsv1[1] - hsv2[1])
    v_diff = abs(hsv1[2] - hsv2[2])
    return h_diff + s_diff + v_diff

def classify_brightness(input_value):
    """
    Classify brightness into categories: Bright, Neutral, or Dark.

    Parameters:
    - input_value (float or LabColor): The lightness value (L*) or LabColor object.

    Returns:
    - str: Brightness category ('Bright', 'Neutral', 'Dark').
    """
    if isinstance(input_value, LabColor):
        l_value = input_value.lab_l
    else:
        l_value = input_value

    if l_value > 70:
        return "Bright"
    elif 40 < l_value <= 70:
        return "Neutral"
    else:
        return "Dark"
    
# 综合推荐结果
def get_recommendations(target_lab, furniture_colors_lab):
    """
    综合推荐逻辑，包括 ΔE 和亮度分类。
    """
    results = []
    for furniture in furniture_colors_lab:
        lab_color = furniture.get('lab_color')
        if not isinstance(lab_color, LabColor):
            print(f"DEBUG: Skipping item {furniture.get('name', 'Unknown')} due to missing or invalid 'lab_color'.")
            continue

        # Calculate Delta E and classify brightness
        try:
            delta_e = delta_e_cie2000(lab_color, target_lab)
            brightness = classify_brightness(lab_color)
            results.append({
                "name": furniture["name"],
                "delta_e": delta_e,
                "brightness": brightness,
                "item": furniture
            })
        except Exception as e:
            print(f"ERROR: Failed to process {furniture['name']} with error: {e}")

    # Sort results by Delta E (lower is better)
    sorted_results = sorted(results, key=lambda x: x["delta_e"])

    # Fallback logic if no matches or matches are poor
    if not sorted_results or sorted_results[0]['delta_e'] > 30:  # Threshold for poor matches
        print("No direct match found. Using fallback to closest color.")
        closest_color = find_closest_color(target_lab, fallback_rgb_ranges)
        print(f"Fallback to color: {closest_color['name']}")
        return [{
            "name": closest_color["name"],
            "delta_e": closest_color["delta_e"],
            "brightness": "Fallback",
            "item": closest_color
        }]

    return sorted_results


def find_closest_color(target_color, color_ranges_lab):
    """
    在 CIELAB 空间中查找与目标颜色最接近的颜色。
    """
    min_delta_e = float('inf')
    closest_color = None

    for category, colors in color_ranges_lab.items():
        for color_name, lab_color in colors.items():
            if not isinstance(lab_color, LabColor):
                print(f"DEBUG: Skipping invalid LabColor for {color_name} in category {category}.")
                continue
            delta_e = delta_e_cie2000(target_color, lab_color)
            if delta_e < min_delta_e:
                min_delta_e = delta_e
                closest_color = {"category": category, "name": color_name, "delta_e": delta_e, "lab_color": lab_color}

    if closest_color is None:
        print("DEBUG: No valid closest color found.")
        return {
            "category": "Fallback",
            "name": "Fallback Color",
            "delta_e": float('inf'),
            "lab_color": LabColor(0, 0, 0)
        }

    return closest_color

def recommend_with_fallback(furniture_data, target_params, weights, color_ranges_lab=None, fallback_rgb_ranges=None):
    """
    在推荐逻辑中加入回退机制和动态调整。

    参数：
        furniture_data: 家具数据列表。
        target_params: 目标参数，包括亮度目标和颜色比例目标。
        weights: 综合评分的权重。
        color_ranges_lab: 用于颜色范围回退的 CIELAB 数据。
        fallback_rgb_ranges: 用于颜色回退的 RGB 范围。

    返回：
        最优推荐列表。
    """
    valid_items = [item for item in furniture_data if item['lab_color'] is not None]

    # 如果无有效家具，生成默认虚拟家具
    if not valid_items:
        print("No valid items. Generating fallback furniture...")
        return calculate_combined_scores(fallback_items, target_params, weights)

    recommendations = []
    for item in valid_items:
        delta_e = delta_e_cie2000(item['lab_color'], target_params['target_color'])
        if delta_e <= 20:
            recommendations.append(item)

    if not recommendations:
        # 使用亮度和价格回退逻辑
        fallback_items = [
            item for item in valid_items
            if item['lightness'] is not None and target_params['budget_min'] <= item['price'] <= target_params['budget_max']
        ]
        recommendations = sorted(
            fallback_items, key=lambda x: abs(x['lightness'] - target_params['brightness_target'])
        )[:5]

    if not recommendations:
        # 最后回退到黑白灰比例
        fallback_items = [
            item for item in valid_items if item['bw_ratio'] is not None
        ]
        recommendations = sorted(
            fallback_items, key=lambda x: abs(x['bw_ratio']['gray_ratio'] - target_params['proportion_target'])
        )[:5]

    if not recommendations:
        # 回退到颜色范围
        if color_ranges_lab:
            closest_color = find_closest_color(target_params['target_color'], color_ranges_lab)
            recommendations = [{
                "name": "Fallback",
                "lab_color": closest_color['lab_color'],
                "price": 0
            }]
        elif fallback_rgb_ranges:
            closest_color = find_closest_color(target_params['target_color'], fallback_rgb_ranges)
            recommendations = [{
                "name": "Fallback",
                "lab_color": closest_color['lab_color'],
                "price": 0
            }]

    # 调整亮度和颜色比例
    adjusted_items = adjust_color_brightness_and_proportion(
        recommendations, target_params['brightness_target'], target_params['proportion_target']
    )

    return calculate_combined_scores(adjusted_items, target_params, weights)

def find_analogous_colors(hue, angle=30):
    """Find analogous colors based on a hue angle."""
    analogous_hues = [(hue - angle) % 360, (hue + angle) % 360]
    return analogous_hues

def find_complementary_color(hue):
    """Find the complementary color of a given hue."""
    complementary_hue = (hue + 180) % 360
    return complementary_hue

def classify_color_by_brightness(lightness):
    """Classify color into bright, neutral, or dark based on L value."""
    if lightness > 70:
        return "Bright"
    elif lightness < 30:
        return "Dark"
    else:
        return "Neutral"

# TODO: 更强，更好的logic
def classify_color_by_hsv(h, s, v):
    """Classify color based on HSV into pastel, vibrant, or muted."""
    if s < 0.2 and v > 0.8:
        return "Pastel"
    elif s > 0.7 and v > 0.5:
        return "Vibrant"
    elif s < 0.5 and v < 0.5:
        return "Muted"
    else:
        return "Standard"

# 计算颜色距离
def color_distance(color1, color2):
    """
    计算颜色的欧几里得距离（ΔE）。
    """
    if isinstance(color1, LabColor):
        color1 = (color1.lab_l, color1.lab_a, color1.lab_b)
    if isinstance(color2, LabColor):
        color2 = (color2.lab_l, color2.lab_a, color2.lab_b)

    # Compute Euclidean distance
    return math.sqrt(sum((c1 - c2) ** 2 for c1, c2 in zip(color1, color2)))


def calculate_delta_e(lab1, lab2):
    """
    Calculate the Delta E (CIE76) between two LAB colors.
    
    Parameters:
    lab1 (tuple): First LAB color as (L, A, B).
    lab2 (tuple): Second LAB color as (L, A, B).
    
    Returns:
    float: The Delta E value.
    """
    return math.sqrt(sum((a - b) ** 2 for a, b in zip(lab1, lab2)))

def hue_to_lab(hue):
    """Convert a hue value to a LAB color for Delta E calculation."""
    # Assuming a fixed saturation and value for conversion
    saturation = 1.0
    value = 1.0
    rgb = colorsys.hsv_to_rgb(hue / 360, saturation, value)
    srgb_color = sRGBColor(rgb[0], rgb[1], rgb[2])
    lab_color = convert_color(srgb_color, LabColor)
    return lab_color

def find_best_matching_color(target_hue, furniture_hues):
    """Find the best matching color based on analogous and complementary logic."""
    analogous_hues = find_analogous_colors(target_hue)
    complementary_hue = find_complementary_color(target_hue)

    # Convert the target hue to LAB for Delta E calculation
    target_lab = hue_to_lab(target_hue)

    # Evaluate ΔE for all candidate hues
    best_match = None
    min_delta_e = float('inf')

    for hue in furniture_hues:
        candidate_lab = hue_to_lab(hue)
        if hue in analogous_hues or hue == complementary_hue:
            delta_e = calculate_delta_e(
                (target_lab.lab_l, target_lab.lab_a, target_lab.lab_b),
                (candidate_lab.lab_l, candidate_lab.lab_a, candidate_lab.lab_b),
            )
            if delta_e < min_delta_e:
                min_delta_e = delta_e
                best_match = hue

    return best_match or complementary_hue  # Fallback to complementary color if no match

# 综合评分计算逻辑
def calculate_combined_score(furniture_data, target_color, budget, w_lightness=0.4, w_color=0.4, w_price=0.2, w_bw_ratio=0.1):
    """
    综合评分函数。
    S = w_lightness * S亮度 + w_color * S颜色 + w_price * S价格 + w_bw_ratio * S黑白灰比例。
    """
    budget_mid = sum(budget) / 2
    budget_range = budget[1] - budget[0]

    scores = []
    for item in furniture_data:
        # 计算颜色分值
        delta_e = color_distance(item['lab_color'], target_color)
        color_score = 1 / (1 + delta_e)

        # 计算价格分值
        price_score = max(0, 1 - abs(item['price'] - budget_mid) / budget_range)

        # 计算亮度分值
        lightness_score = 0
        if 'lightness' in item:
            lightness_score = 1 - abs(item['lightness'] - target_color.lab_l) / 100

        # 计算黑白灰比例得分
        bw_ratio_score = 0
        if 'bw_ratio' in item:
            bw_ratio = item['bw_ratio']['gray_ratio']
            target_ratio = 0.5  # 假设目标灰比例
            bw_ratio_score = max(0, 1 - abs(bw_ratio - target_ratio))

        # 综合评分
        combined_score = (
            w_lightness * lightness_score +
            w_color * color_score +
            w_price * price_score +
            w_bw_ratio * bw_ratio_score
        )

        scores.append({
            "name": item['name'],
            "color_score": color_score,
            "price_score": price_score,
            "lightness_score": lightness_score,
            "bw_ratio_score": bw_ratio_score,
            "combined_score": combined_score,
            "item": item
        })

    return sorted(scores, key=lambda x: x["combined_score"], reverse=True)[:5]
