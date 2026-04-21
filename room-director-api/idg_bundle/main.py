import logging
import json
import os
from datetime import datetime
from recommendation import (
    recommend_furniture, analyze_room_colors, generate_multiple_recommendations,
    calculate_global_color_distribution, format_recommendation_for_serialization
)
from fallback_mechanism import preprocess_furniture_data, fallback_mechanism
from gen_test import generate_test_scenario
from color_ranges import fallback_rgb_ranges
import math
import sys
from colormath.color_objects import sRGBColor, LabColor
from colormath.color_conversions import convert_color
from faker import Faker
fake = Faker()


from image import attach_room_specific_images

LOG_FOLDER = "process_logs"
RESULTS_FOLDER = "results"
TEST_DATABASE_FOLDER = "test_database"
for folder in [LOG_FOLDER, RESULTS_FOLDER, TEST_DATABASE_FOLDER]:
    if not os.path.exists(folder):
        os.makedirs(folder)

def get_timestamp():
    return datetime.now().strftime("%Y%m%d_%H%M")

def get_choice_name(choice):
    choice_mapping = {
        "1": "color",
        "2": "budget",
        "3": "combine",
        "4": "analysis",
        "5": "multi_option",
        "6": "combination",
        "7": "weights"
    }
    return choice_mapping.get(choice, "unknown")

choice_name = "unknown"
log_path = os.path.join(LOG_FOLDER, f"{get_timestamp()}_{choice_name}.txt")
logging.basicConfig(
    filename=log_path,
    level=logging.DEBUG,
    format="%(asctime)s - %(message)s",
    filemode="w",
    encoding="utf-8"  
)

class PrintToConsoleAndFile:
    def __init__(self, log_path):
        self.log_file = open(log_path, "a", encoding="utf-8")
        self.console = sys.__stdout__
    def write(self, message):
        self.log_file.write(message)
        self.log_file.flush()
        self.console.write(message)
    def flush(self):
        self.log_file.flush()
        self.console.flush()

sys.stdout = PrintToConsoleAndFile(log_path)
sys.stderr = PrintToConsoleAndFile(log_path)

def log_filtered_data(filtered_data):
    for item in filtered_data:
        logging.warning(f"Filtered out item due to missing or invalid data: {item}")

def get_user_color_choice():
    """Prompt user to choose a color category and a specific color."""
    print("\nChoose a main color category:")
    for key, category in fallback_rgb_ranges.items():
        print(f"{key}. {category['color_category']}")
    category_choice = input("Enter category number: ").strip()
    if not category_choice.isdigit() or int(category_choice) not in fallback_rgb_ranges:
        print("Invalid choice. Please restart.")
        return None, None, None
    selected_category = fallback_rgb_ranges[int(category_choice)]
    print("\nAvailable colors:")
    for name, hex_value in selected_category['color_type'].items():
        print(f"- {name} ({hex_value})")
    color_choice = input("\nEnter your chosen color name: ").strip()
    if color_choice not in selected_category['color_type']:
        print("Invalid color choice. Please restart.")
        return None, None, None
    chosen_color_hex = selected_category['color_type'][color_choice]
    return selected_category["color_category"], color_choice, chosen_color_hex

def labcolor_to_dict(obj):
    if hasattr(obj, "lab_l") and hasattr(obj, "lab_a") and hasattr(obj, "lab_b"):
        return {"lab_l": obj.lab_l, "lab_a": obj.lab_a, "lab_b": obj.lab_b}
    raise TypeError(f"Object of type {obj.__class__.__name__} is not JSON serializable")

def save_results(selected_room, selected_style, recommendations, choice, budget, target_color_info, global_distribution):
    timestamp = get_timestamp()
    choice_name = get_choice_name(choice)
    filename = f"{timestamp}_{choice_name}.json"
    filepath = os.path.join(RESULTS_FOLDER, filename)
    
    total_price = sum(rec["item"]["price"] for rec in recommendations)
    target_color_dict = target_color_info["lab_color"] if target_color_info and target_color_info["lab_color"] else None
    brightness_distribution = {
        "Bright": f"{global_distribution['white_ratio']:.2%}",
        "Neutral": f"{global_distribution['gray_ratio']:.2%}",
        "Dark": f"{global_distribution['black_ratio']:.2%}"
    }
    
    results_data = {
        "room_type": selected_room,
        "style": selected_style,
        "recommendation_mode": choice_name,
        "budget_range": budget,
        "total_price": round(total_price, 2),
        "target_color": {
            "category": target_color_info["category"],
            "color_name": target_color_info["color_name"],
            "color_value": target_color_info["color_value"],
            "lab_color": target_color_dict
        } if target_color_info and target_color_info["category"] else None,
        "brightness_distribution": brightness_distribution,
        "recommendations": [
            format_recommendation_for_serialization(rec) for rec in recommendations
        ]
    }
    
    with open(filepath, "w", encoding="utf-8") as file:
        json.dump(results_data, file, ensure_ascii=False, indent=4)
    
    print(f"Results saved to {filepath}")

def save_test_database(data, choice):
    timestamp = get_timestamp()
    choice_name = get_choice_name(choice)
    filename = f"{timestamp}_{choice_name}_test.json"
    filepath = os.path.join(TEST_DATABASE_FOLDER, filename)
    with open(filepath, "w", encoding="utf-8") as file:
        json.dump(data, file, ensure_ascii=False, indent=4, default=labcolor_to_dict)
    print(f"Test database saved to {filepath}")

def preprocess_and_validate_data(furniture_data):
    logging.debug("Preprocessing furniture data.")
    preprocessed_data = preprocess_furniture_data(furniture_data)
    valid_data = [item for item in preprocessed_data if item.get('lab_color') is not None]
    filtered_data = [item for item in preprocessed_data if item not in valid_data]
    log_filtered_data(filtered_data)
    return valid_data

def validate_fallback_output(recommendations):
    if not recommendations:
        logging.error("Fallback mechanism returned no recommendations.")
        return False
    for rec in recommendations:
        if not rec.get("item") or not isinstance(rec["item"], dict):
            logging.error(f"Invalid fallback recommendation: {rec}")
            return False
    return True


ROOM_ALLOWED_TYPES = {
    "Living Room": [
        "armchairs-chaises-fu006",
        "lounge-furniture-66004",
        "sofas-sectional-fu003",
        "sideboards-buffets-sofa-tables-30454",
        "tv-media-furniture-10475",
        "bookcases-shelving-units-st002",
        "display-storage-cabinets-st0003",
        "gaming-furniture-55002",
        "room-dividers-46780",
        "tables-desks-fu004"
    ],
    "Bedroom": [
        "armoires-wardrobes-19053",
        "beds-bm10024",
        "dressers-storage-drawers-003",
        "kids-furniture-58030",
        "chairs-fu002",
        "bookcases-shelving-units-st002",
        "display-storage-cabinets-st0003",
        "tables-desks-fu004"
    ]
}

def filter_furniture_by_room(furniture_data, room):
    """Filter furniture data so that only items whose name includes one of the allowed furniture type keys for the room are retained."""
    allowed_types = ROOM_ALLOWED_TYPES.get(room, [])
    filtered = []
    seen_types = set()  
    for item in furniture_data:
        name_lower = item.get("name", "").lower()
        for ftype in allowed_types:
            if ftype.lower() in name_lower:
                
                if ftype not in seen_types:
                    filtered.append(item)
                    seen_types.add(ftype)
                break
    return filtered

def main():
    room_types = ["Bedroom", "Living Room"]
    print("\nChoose a Room Type:")
    for idx, room in enumerate(room_types, 1):
        print(f"{idx}. {room}")
    
    room_choice = input("Enter your choice (1-2): ").strip()
    while room_choice not in ["1", "2"]:
        print("❌ Invalid choice. Please enter 1 or 2.")
        room_choice = input("Enter your choice (1-2): ").strip()
    selected_room = room_types[int(room_choice) - 1]
    
    styles = ["Chinese", "Japanese", "Modern", "Industrial", "Scandinavian", "Mediterranean"]
    print("\nChoose a Style:")
    for idx, style in enumerate(styles, 1):
        print(f"{idx}. {style}")
    
    style_choice = input("Enter your choice (1-6): ").strip()
    while style_choice not in [str(i) for i in range(1, 7)]:
        print("❌ Invalid choice. Please enter a number between 1 and 6.")
        style_choice = input("Enter your choice (1-6): ").strip()
    selected_style = styles[int(style_choice) - 1]
    
    print(f"\n✅ Selected Room Type: {selected_room}")
    print(f"✅ Selected Style: {selected_style}")
    
    test_scenario = generate_test_scenario()
    furniture_data = test_scenario["furniture_data"]
    default_budget = test_scenario["budget"]
    
    
    save_test_database(test_scenario, "test")
    
    print("\nDEBUG: Initial Furniture Data Sample")
    for item in furniture_data[:5]:
        print(item)
    
    furniture_data = preprocess_and_validate_data(furniture_data)
    if not furniture_data:
        logging.error("No valid furniture data available after preprocessing.")
        print("No valid furniture data. Check the input.")
        return

    
    furniture_data = filter_furniture_by_room(furniture_data, selected_room)
    if not furniture_data:
        print("No furniture items match the selected room type. Check your test data.")
        return
    
    print("\nDEBUG: Furniture Data After Preprocessing and Room Filtering")
    for item in furniture_data:
        print(item)
    
    print("Select recommendation mode:")
    print("1. Preference-only mode")
    print("2. Budget-only mode")
    print("3. Combined preference and budget mode")
    print("4. Room main color analysis mode")
    print("5. Multi-option recommendation mode")
    print("6. Furniture combination recommendation mode")
    print("7. Set recommendation weights")
    choice = input("Enter your choice (1-7): ").strip()
    
    target_color = None
    target_color_info = {
        "category": None,
        "color_name": None,
        "color_value": None,
        "lab_color": None
    }
    
    if choice in ["1", "3"]:
        category_name, chosen_color, chosen_color_hex = get_user_color_choice()
        if not chosen_color:
            print("No valid color selected. Exiting.")
            return
        
        chosen_color_rgb = sRGBColor.new_from_rgb_hex(chosen_color_hex)
        target_color = convert_color(chosen_color_rgb, LabColor)
        
        target_color_info = {
            "category": category_name,
            "color_name": chosen_color,
            "color_value": chosen_color_hex,
            "lab_color": {
                "lab_l": target_color.lab_l,
                "lab_a": target_color.lab_a,
                "lab_b": target_color.lab_b
            }
        }
        
        print(f"\n✅ Selected Color: {chosen_color} ({chosen_color_hex}) from {category_name}")
    
    budget = default_budget
    if choice in ["2", "3", "6", "7"]:
        budget_input = input("Enter your budget range (enter two numbers separated by space, e.g. '500 800', or a single maximum value, e.g. '800'): ").strip()
        tokens = budget_input.split()
    
        if len(tokens) == 1:
            try:
                max_budget = float(tokens[0])
                budget = (0, max_budget)
            except ValueError:
                print("Invalid input. Using default budget range.")
        elif len(tokens) >= 2:
            try:
                min_budget = float(tokens[0])
                max_budget = float(tokens[1])
                if min_budget < 0 or max_budget < min_budget:
                    print("Invalid range. Using default budget range.")
                    budget = default_budget
                else:
                    budget = (min_budget, max_budget)
            except ValueError:
                print("Invalid input. Using default budget range.")
                budget = default_budget
        else:
            budget = default_budget
    
    global choice_name
    choice_name = get_choice_name(choice)
    try:
        recommendations = None
        fallback_params = None
    
        if choice == "1":
            logging.debug("Preference-only mode selected.")
            recommendations = recommend_furniture(furniture_data, target_color, budget, preference_only=True)
            fallback_params = {
                "budget": None,
                "target_color": target_color,
                "brightness_target": 50,
                "proportion_target": 0.5
            }
        elif choice == "2":
            logging.debug("Budget-only mode selected.")
            target_color_passed = target_color if target_color else None
            recommendations = recommend_furniture(furniture_data, target_color_passed, budget, budget_only=True)
            fallback_params = {
                "budget": budget,
                "target_color": None,
                "brightness_target": None,
                "proportion_target": None
            }
        elif choice == "3":
            logging.debug("Combined mode selected.")
            recommendations = recommend_furniture(furniture_data, target_color, budget, method="genetic")
            fallback_params = {
                "budget": budget,
                "target_color": target_color,
                "brightness_target": 50,
                "proportion_target": 0.5
            }
        elif choice == "4":
            logging.debug("Room color analysis mode selected.")
            room_colors = [{"brightness": 80}, {"brightness": 60}]
            room_analysis = analyze_room_colors(room_colors)
            print(f"Room analysis result: {room_analysis}")
            return
        elif choice == "5":
            logging.debug("Multi-option recommendation mode selected.")
            recommendations = generate_multiple_recommendations(target_color, furniture_data)
        elif choice == "6":
            logging.debug("Furniture combination recommendation mode selected.")
            recommendations = recommend_furniture(furniture_data, target_color, budget, method="annealing")
        elif choice == "7":
            logging.debug("Set recommendation weights mode selected.")
            color_weight = float(input("Color preference weight: "))
            budget_weight = float(input("Budget preference weight: "))
            brightness_weight = float(input("Brightness preference weight: "))
            total_weight = color_weight + budget_weight + brightness_weight
            if not math.isclose(total_weight, 1.0):
                print("Weights must sum to 1.0. Try again.")
                return
            weights = {"color": color_weight, "budget": budget_weight, "brightness": brightness_weight}
            recommendations = recommend_furniture(furniture_data, target_color, budget, weights=weights)
        else:
            print("Invalid choice. Restart the program.")
            return
    
        if not recommendations:
            logging.debug("No recommendations found. Using fallback mechanism.")
            print(f"DEBUG: Calling fallback_mechanism with target_params: {fallback_params}")
            print(f"DEBUG: Fallback parameters: {fallback_params}")
            recommendations = fallback_mechanism(furniture_data, fallback_params)
            if not validate_fallback_output(recommendations):
                print("Fallback mechanism failed.")
                return
    
        if recommendations:
            print("\nRecommendations:")
            for rec in recommendations:
                item = rec["item"]
                print(f"Name: {item['name']}, Price: {item['price']}, Score: {rec.get('combined_score', 0):.3f}")
            formatted_recommendations = [
                format_recommendation_for_serialization(rec) for rec in recommendations
            ]
            
            formatted_recommendations = attach_room_specific_images(formatted_recommendations, selected_room)
            
            
            global_distribution = calculate_global_color_distribution([rec["item"] for rec in recommendations])
            save_results(selected_room, selected_style, formatted_recommendations, choice, budget, target_color_info, global_distribution)
            print("\nBrightness and color ratio distribution:")
            print(f"Bright: {global_distribution['white_ratio']:.2%}")
            print(f"Neutral: {global_distribution['gray_ratio']:.2%}")
            print(f"Dark: {global_distribution['black_ratio']:.2%}")
        else:
            print("\nNo valid recommendations.")
            logging.debug("No recommendations after fallback.")
    except Exception as e:
        logging.error(f"Error during execution: {e}")
        print(f"An error occurred: {e}")
        raise e

if __name__ == "__main__":
    main()
