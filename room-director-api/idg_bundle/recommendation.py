
from input_validation import validate_inputs
from fallback_mechanism import fallback_mechanism
from scoring import adjust_weights
from faker import Faker

fake = Faker()


from color_processing import (
    get_recommendations,
    find_closest_color,
    calculate_combined_score,
    find_analogous_colors,
    find_complementary_color,
    hue_to_lab,
    calculate_delta_e,
    classify_color_by_brightness,
)


from optimization import (
    greedy_initial_solution,
    knapsack_branch_and_bound,
    genetic_algorithm,
    simulated_annealing_preference,
)


from colormath.color_conversions import convert_color
from colormath.color_objects import LabColor, sRGBColor

def analyze_room_colors(room_colors):
    """Analyze overall room color brightness and color distribution."""
    total_brightness = sum(color["brightness"] for color in room_colors)
    avg_brightness = total_brightness / len(room_colors)
    brightness_category = "Bright Room" if avg_brightness > 70 else "Dark Room"
    return {
        "average_brightness": avg_brightness,
        "category": brightness_category
    }

def calculate_global_color_distribution(furniture_data):
    """Calculate global color distribution of furniture data."""
    total_black = total_white = total_gray = total_items = 0

    for item in furniture_data:
        if 'bw_ratio' in item and item['bw_ratio'] is not None:
            total_black += item['bw_ratio']['black_ratio']
            total_white += item['bw_ratio']['white_ratio']
            total_gray += item['bw_ratio']['gray_ratio']
            total_items += 1

    return {
        "black_ratio": total_black / total_items if total_items > 0 else 0,
        "white_ratio": total_white / total_items if total_items > 0 else 0,
        "gray_ratio": total_gray / total_items if total_items > 0 else 0,
    }

def analyze_room_colors(room_colors):
    """Analyze overall room color brightness."""
    avg_brightness = sum(color["brightness"] for color in room_colors) / len(room_colors)
    return "Bright Room" if avg_brightness > 70 else "Dark Room"

def generate_harmony_combinations(target_hue):
    """Generate harmonious color combinations."""
    return {
        "monochromatic": [(target_hue + i) % 360 for i in range(-30, 31, 10)],
        "triadic": [(target_hue + 120) % 360, (target_hue + 240) % 360],
        "complementary": [(target_hue + 180) % 360],
        "analogous": find_analogous_colors(target_hue),
    }

def preprocess_furniture_data(furniture_data):
    """Ensure all items have valid LabColor representations."""
    for item in furniture_data:
        if 'lab_color' not in item or not isinstance(item['lab_color'], LabColor):
            if 'color' in item:
                if isinstance(item['color'], LabColor):
                    
                    item['lab_color'] = item['color']
                elif isinstance(item['color'], tuple) and len(item['color']) == 3:
                    try:
                        
                        rgb_color = sRGBColor(*item['color'], is_upscaled=True)
                        item['lab_color'] = convert_color(rgb_color, LabColor)
                    except Exception as e:
                        
                        print(f"Error converting color for item {item.get('name', 'Unknown')}: {e}")
                        item['lab_color'] = None
                else:
                    
                    print(f"Invalid color format for item {item.get('name', 'Unknown')}: {item['color']}")
                    item['lab_color'] = None
            else:
                
                print(f"Missing color for item {item.get('name', 'Unknown')}")
                item['lab_color'] = None
        else:
            
            print(f"Item {item.get('name', 'Unknown')} already has a LabColor representation.")

    
    valid_items = [item for item in furniture_data if item['lab_color'] is not None]
    invalid_items = [item for item in furniture_data if item['lab_color'] is None]
    print(f"Preprocessing completed: {len(valid_items)} valid items, {len(invalid_items)} invalid items.")

    return furniture_data

def generate_multiple_recommendations(target_color, furniture_data):
    """Generate multiple recommendation options based on brightness and color categories."""
    analogous_hues = find_analogous_colors(target_color)
    complementary_hue = find_complementary_color(target_color)

    recommendations = {
        "main_color": [],
        "analogous": [],
        "complementary": [],
        "neutral": [],
        "dark": [],
        "bright": []
    }

    for item in furniture_data:
        if 'lab_color' not in item or not isinstance(item['lab_color'], LabColor):
            print(f"DEBUG: Invalid lab_color for item {item['name']}: {item.get('lab_color')}")

        
        brightness_category = classify_color_by_brightness(item['lab_color'].lab_l)
        if brightness_category == "Dark":
            recommendations["dark"].append(item)
        elif brightness_category == "Bright":
            recommendations["bright"].append(item)
        else:
            recommendations["neutral"].append(item)

        if isinstance(target_color, LabColor):
            
            delta_e = calculate_delta_e(target_color, item['lab_color'])
            if delta_e < 15:
                recommendations['main_color'].append(item)
            elif item['lab_color'] in analogous_hues:
                recommendations['analogous'].append(item)
            elif item['lab_color'] == complementary_hue:
                recommendations['complementary'].append(item)
        else:
            raise TypeError("target_color must be a LabColor object.")

    return recommendations

def recommend_furniture(
    furniture_data, target_color, budget, method="genetic", preference_only=False, 
    budget_only=False, must_include=None, user_preferences=None, fallback_rgb_ranges=None
):
    """
    推荐家具：支持多种优化目标。
    """
    validate_inputs(target_color, budget)

    
    if user_preferences is None:
        
        
        
        
        
        
        weights = [0.6, 0.4, 0.0]
        
    if preference_only == True:
        
        
        
        
        
        
        weights = [0.7, 0.3, 0.0]

    if budget_only == True:
        
        
        
        
        
        
        weights = [0.3, 0.7, 0.0]

    
    

    
    must_include_index = None
    if must_include:
        must_include_index = next(
            (i for i, item in enumerate(furniture_data) if item['name'] == must_include['name']), 
            None
        )
        if must_include_index is None:
            raise ValueError(f"Must-include item '{must_include['name']}' not found in furniture_data.")

    
    furniture_data = preprocess_furniture_data(furniture_data)

    
    filtered_data = [
        item for item in furniture_data
        if isinstance(item.get('lab_color'), LabColor) and budget[0] <= item['price'] <= budget[1]
    ]

    if not filtered_data:
        print("⚠️ No valid candidates after filtering for color or budget constraints. Checking alternative options...")

        
        budget_filtered = [
            item for item in furniture_data if budget and budget[0] <= item["price"] <= budget[1]
        ]

        if budget_filtered:
            print("✅ Budget fallback activated: Using real furniture that matches budget.")
            return sorted(budget_filtered, key=lambda x: abs(x["price"] - sum(budget) / 2))[:5]  

        
        print("⚠️ No real furniture matches. Generating virtual furniture as last resort...")

        fallback_params = {
            "budget": budget if (budget and not preference_only) else None,
            "target_color": target_color if (target_color and not budget_only) else None,
            "brightness_target": 50 if not budget_only else None,
            "proportion_target": 0.5 if not budget_only else None
        }

        return fallback_mechanism(furniture_data, fallback_params)  

    if preference_only:
        
        if not isinstance(target_color, LabColor):
            raise TypeError("Target color must be a LabColor instance.")

        
        target_lab = LabColor(
            lab_l=target_color.lab_l, 
            lab_a=target_color.lab_a, 
            lab_b=target_color.lab_b
        )

        
        print("DEBUG: Running initial recommendations with target LabColor:", target_lab)
        initial_recommendations = get_recommendations(target_lab, furniture_data)

        
        if not initial_recommendations:
            print("No direct match found. Using fallback to analogous and complementary colors.")

            
            analogous_hues = find_analogous_colors(target_color)
            complementary_hue = find_complementary_color(target_color)

            fallback_candidates = [
                item for item in filtered_data
                if isinstance(item.get('lab_color'), LabColor) and (
                    item['lab_color'].lab_a in analogous_hues or
                    item['lab_color'].lab_a == complementary_hue
                )
            ]

            if not fallback_candidates:
                print("No valid fallback candidates. Using default fallback.")

                
                fallback_lab_color = LabColor(lab_l=50, lab_a=0, lab_b=0)  
                fallback_rgb_color = convert_color(fallback_lab_color, sRGBColor)

                fallback_color = {
                    "name": "Fallback Color",
                    "lab_color": fallback_lab_color,
                    "delta_e": float("inf"),
                    "color": (fallback_rgb_color.rgb_r, fallback_rgb_color.rgb_g, fallback_rgb_color.rgb_b),
                    "price": 0
                }

                fallback_item = {
                    "name": fallback_color["name"],
                    "lab_color": fallback_color["lab_color"],
                    "price": 0,
                    "color": (
                        fallback_color["lab_color"].lab_l,
                        fallback_color["lab_color"].lab_a,
                        fallback_color["lab_color"].lab_b,
                    ),
                }

                
                initial_recommendations = [{
                    "item": fallback_item,
                    "delta_e": fallback_color["delta_e"],
                    "brightness": "Fallback"
                }]
                
            else:
                
                initial_recommendations = [
                    {
                        "item": candidate,
                        "delta_e": calculate_delta_e(target_lab, candidate["lab_color"]),
                        "brightness": classify_color_by_brightness(candidate["lab_color"].lab_l)
                    }
                    for candidate in fallback_candidates
                ]

        
        furniture_candidates = [
            {"item": rec["item"], "combined_score": rec["delta_e"]} for rec in initial_recommendations
            if "item" in rec and isinstance(rec["item"], dict)
        ]

        if not furniture_candidates:
            print("No valid candidates for optimization. Initial recommendations were:")
            for rec in initial_recommendations:
                print(rec)
            raise ValueError("No valid candidates generated after fallback. Please check the input data and fallback logic.")

        print("DEBUG: Valid candidates for optimization:", furniture_candidates)

        
        optimized_recommendations = simulated_annealing_preference(furniture_candidates, target_color)

        
        return [
            {
                "item": {
                    **item["item"],  
                    "name": item["item"].get("name", f"Unnamed Item {index}"),  
                },
                "combined_score": item["combined_score"]
            }
            for index, item in enumerate(optimized_recommendations)
        ]


    elif budget_only:
        
        
        
        
        
        
        
        
        
        
        
        
        
        initial_solution = greedy_initial_solution(
            [item['price'] for item in furniture_data], 
            [item['price'] for item in furniture_data], 
            budget[1], 
            must_include_index
        )
        max_value, best_items = knapsack_branch_and_bound(
            [item['price'] for item in furniture_data],
            [item['price'] for item in furniture_data],
            budget[1],
            initial_solution
        )
        selected_items = [ 
            {
                "item": furniture_data[i],
                "combined_score": furniture_data[i]["price"] / budget[1] 
            }
            for i in range(len(furniture_data)) if best_items[i] == 1
        ]
        return selected_items[:5]

    else:
        
        candidates = calculate_combined_score(furniture_data, target_color, budget, w_color=weights[0], w_price=weights[1])

        
        valid_candidates = [
            item for item in candidates
            if 'item' in item and 'price' in item['item'] and 'color' in item['item']
        ]

        if not valid_candidates:
            print("No valid candidates after scoring. Calling fallback mechanism...")
            fallback_params = {
                "budget": budget if not preference_only else None,
                "target_color": target_color if not budget_only else None,
                "brightness_target": 50 if not budget_only else None,  
                "proportion_target": 0.5 if not budget_only else None  
            }
            return fallback_mechanism(furniture_data, fallback_params)

        
        if must_include_index:
            filtered_candidates = [
                item for item in valid_candidates
                if item['item']['price'] <= budget[1] or item['item'] == must_include['name']
            ]
        else:
            filtered_candidates = [
                item for item in valid_candidates
                if item['item']['price'] <= budget[1]
            ]

        if not filtered_candidates:
            raise ValueError("No valid candidates after filtering for budget constraints.")

        
        if method == "genetic":
            return genetic_algorithm(filtered_candidates, target_color, budget)
        elif method == "annealing":
            return simulated_annealing_preference(filtered_candidates, target_color)
        else:
            raise ValueError("Unsupported optimization method!")

def format_recommendation_for_serialization(recommendation):
    """
    Format a recommendation item to make it JSON serializable.

    Parameters:
        recommendation: A single recommendation dictionary.

    Returns:
        Formatted recommendation with LabColor converted to a dictionary.
    """
    item = recommendation.get("item")
    if item and isinstance(item.get("lab_color"), LabColor):
        lab_color = item["lab_color"]
        item["lab_color"] = {
            "lab_l": lab_color.lab_l,
            "lab_a": lab_color.lab_a,
            "lab_b": lab_color.lab_b
        }
    return recommendation