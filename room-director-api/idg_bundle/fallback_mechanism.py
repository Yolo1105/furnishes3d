import random
from colormath.color_objects import LabColor, sRGBColor
from colormath.color_conversions import convert_color
from color_processing import calculate_delta_e
from faker import Faker

fake = Faker()

def preprocess_furniture_data(furniture_data):
    """
    Preprocess furniture data to ensure valid LabColor and lightness values.

    Parameters:
        furniture_data: List of furniture data.

    Returns:
        Preprocessed furniture data with LabColor and lightness.
    """
    for item in furniture_data:
        if 'color' in item and isinstance(item['color'], tuple):
            try:
                rgb = item['color']
                srgb_color = sRGBColor(rgb[0] / 255.0, rgb[1] / 255.0, rgb[2] / 255.0)
                lab_color = convert_color(srgb_color, LabColor)
                item['lab_color'] = lab_color
                item['lightness'] = lab_color.lab_l
            except Exception as e:
                print(f"Error converting color for item {item.get('name', 'Unknown')}: {e}")
                item['lab_color'] = None
                item['lightness'] = None
        else:
            item['lab_color'] = None
            item['lightness'] = None
    return furniture_data

def fallback_mechanism(furniture_data, target_params):
    """
    Enhanced fallback mechanism to ensure viable results.
    Handles scenarios for budget-only, preference-only, or combined constraints.

    Parameters:
        furniture_data: List of furniture data.
        target_params: Dictionary containing optional constraints:
            - 'budget': Tuple (min_budget, max_budget)
            - 'target_color': LabColor object for color preferences
            - 'brightness_target': Target brightness value
            - 'proportion_target': Target color proportion

    Returns:
        List of recommended furniture items.
    """
    budget = target_params.get('budget')
    target_color = target_params.get('target_color')
    brightness_target = target_params.get('brightness_target')
    proportion_target = target_params.get('proportion_target')

    
    if budget:
        relaxed_budget = (0.5 * budget[0], 1.5 * budget[1])
        relaxed_candidates = [
            item for item in furniture_data
            if item.get('lab_color') and relaxed_budget[0] <= item['price'] <= relaxed_budget[1]
        ]
        if relaxed_candidates:
            print("Fallback: Relaxed budget constraints.")
            return random.sample(relaxed_candidates, min(len(relaxed_candidates), 5))

    
    if brightness_target is not None and proportion_target is not None:
        brightness_tolerance = 20  
        proportion_tolerance = 0.2  
        relaxed_candidates = [
            item for item in furniture_data
            if item.get('lab_color') and
               item.get('lightness') is not None and
               item.get('bw_ratio') and
               abs(item['lightness'] - brightness_target) <= brightness_tolerance and
               abs(item['bw_ratio']['gray_ratio'] - proportion_target) <= proportion_tolerance
        ]
        if relaxed_candidates:
            print("Fallback: Relaxed brightness and proportion constraints.")
            return random.sample(relaxed_candidates, min(len(relaxed_candidates), 5))

    
    if target_color:
        delta_e_threshold = 30  
        delta_e_candidates = [
            item for item in furniture_data
            if item.get('lab_color') and
               calculate_delta_e(item['lab_color'], target_color) <= delta_e_threshold
        ]
        if delta_e_candidates:
            print("Fallback: Filtered by Delta E.")
            return random.sample(delta_e_candidates, min(len(delta_e_candidates), 5))

    
    print("Fallback: Generating virtual furniture items.")
    virtual_furniture = []
    for i in range(5):
        fallback_lab_color = LabColor(
            lab_l=random.uniform(0, 100),
            lab_a=random.uniform(-30, 30),
            lab_b=random.uniform(-30, 30)
        )
        fallback_rgb_color = convert_color(fallback_lab_color, sRGBColor, target_illuminant='d65')
        
        
        fallback_rgb_color = sRGBColor(
            max(0, min(255, fallback_rgb_color.rgb_r * 255)),
            max(0, min(255, fallback_rgb_color.rgb_g * 255)),
            max(0, min(255, fallback_rgb_color.rgb_b * 255)),
            is_upscaled=True
        )
        
        delta_e = calculate_delta_e(
            (fallback_lab_color.lab_l, fallback_lab_color.lab_a, fallback_lab_color.lab_b),
            (target_color.lab_l, target_color.lab_a, target_color.lab_b)
        ) if target_color else float('inf')

        
        gray_ratio = random.uniform(0, 1)
        black_ratio = random.uniform(0, 1 - gray_ratio)
        white_ratio = 1 - (gray_ratio + black_ratio)

        furniture_types = ["Sofa", "Table", "Chair", "Desk", "Cabinet", "Shelf", "Dresser", "Couch"]
        name = f"{fake.unique.company()} {random.choice(furniture_types)}"
        virtual_furniture.append({
            "item": {
                "name": name,
                "price": round(random.uniform(100, 1000), 2),
                "color": (
                    max(0, min(255, fallback_rgb_color.rgb_r * 255)),
                    max(0, min(255, fallback_rgb_color.rgb_g * 255)),
                    max(0, min(255, fallback_rgb_color.rgb_b * 255))
                ),
                "bw_ratio": {"gray_ratio": gray_ratio, "black_ratio": black_ratio, "white_ratio": white_ratio},
                "lab_color": fallback_lab_color,
                "lightness": fallback_lab_color.lab_l
            },
            "combined_score": float('inf')
        })


    if virtual_furniture:
        print("Fallback: Generated virtual furniture.")
        return virtual_furniture

    
    print("Fallback: No valid candidates generated. Returning empty list.")
    return []