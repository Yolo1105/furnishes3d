import csv
import os
import numpy as np
import random
import shutil
from colormath.color_objects import LabColor, sRGBColor
from colormath.color_conversions import convert_color
from colormath.color_diff import delta_e_cie2000

# Monkey-patch numpy.asscalar if it's missing.
if not hasattr(np, 'asscalar'):
    np.asscalar = lambda x: x.item()

def attach_room_specific_images(formatted_recommendations, selected_room):
    """
    For each recommended furniture item, this function:
      1. Determines the expected folder based on the furniture's name.
      2. Loads all CSV files in the folder’s color_distribution directory and compares each CSV color (converted to LabColor)
         with the furniture's LabColor.
      3. Records the best matching hex color.
      4. If no valid match is found, forces a fallback by selecting the first color from the CSV files.
         If no CSV data exists at all, it collects fallback colors from all image folders for the selected room,
         or uses a default color.
      5. Retrieves a corresponding image from the processed_images folder. If no matching image is found,
         randomly selects one from that folder or, as a final fallback, from any image folder for the selected room.
      6. Copies the found image into the result_images directory and updates the recommendation with the new image path.
      
    Parameters:
        formatted_recommendations (list): List of recommendation dictionaries.
        selected_room (str): The selected room type (e.g., "Living Room" or "Bedroom").
    
    Returns:
        list: Updated recommendations with "closest_color" and "closest_image" keys.
    """
    # Mapping of room to folder list.
    ROOM_TO_FOLDERS = {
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
    
    # Mapping from folder to relative CSV and image folder paths.
    FOLDER_TO_CSV_AND_IMAGE = {
        "armchairs-chaises-fu006": {
            "csv_folder": r"dataset\armchairs-chaises-fu006\color_distribution",
            "image_folder": r"dataset\armchairs-chaises-fu006\processed_images"
        },
        "lounge-furniture-66004": {
            "csv_folder": r"dataset\lounge-furniture-66004\color_distribution",
            "image_folder": r"dataset\lounge-furniture-66004\processed_images"
        },
        "sofas-sectional-fu003": {
            "csv_folder": r"dataset\sofas-sectional-fu003\color_distribution",
            "image_folder": r"dataset\sofas-sectional-fu003\processed_images"
        },
        "sideboards-buffets-sofa-tables-30454": {
            "csv_folder": r"dataset\sideboards-buffets-sofa-tables-30454\color_distribution",
            "image_folder": r"dataset\sideboards-buffets-sofa-tables-30454\processed_images"
        },
        "tv-media-furniture-10475": {
            "csv_folder": r"dataset\tv-media-furniture-10475\color_distribution",
            "image_folder": r"dataset\tv-media-furniture-10475\processed_images"
        },
        "bookcases-shelving-units-st002": {
            "csv_folder": r"dataset\bookcases-shelving-units-st002\color_distribution",
            "image_folder": r"dataset\bookcases-shelving-units-st002\processed_images"
        },
        "display-storage-cabinets-st0003": {
            "csv_folder": r"dataset\display-storage-cabinets-st0003\color_distribution",
            "image_folder": r"dataset\display-storage-cabinets-st0003\processed_images"
        },
        "gaming-furniture-55002": {
            "csv_folder": r"dataset\gaming-furniture-55002\color_distribution",
            "image_folder": r"dataset\gaming-furniture-55002\processed_images"
        },
        "room-dividers-46780": {
            "csv_folder": r"dataset\room-dividers-46780\color_distribution",
            "image_folder": r"dataset\room-dividers-46780\processed_images"
        },
        "tables-desks-fu004": {
            "csv_folder": r"dataset\tables-desks-fu004\color_distribution",
            "image_folder": r"dataset\tables-desks-fu004\processed_images"
        },
        "armoires-wardrobes-19053": {
            "csv_folder": r"dataset\armoires-wardrobes-19053\color_distribution",
            "image_folder": r"dataset\armoires-wardrobes-19053\processed_images"
        },
        "beds-bm10024": {
            "csv_folder": r"dataset\beds-bm10024\color_distribution",
            "image_folder": r"dataset\beds-bm10024\processed_images"
        },
        "dressers-storage-drawers-003": {
            "csv_folder": r"dataset\dressers-storage-drawers-003\color_distribution",
            "image_folder": r"dataset\dressers-storage-drawers-003\processed_images"
        },
        "kids-furniture-58030": {
            "csv_folder": r"dataset\kids-furniture-58030\color_distribution",
            "image_folder": r"dataset\kids-furniture-58030\processed_images"
        },
        "chairs-fu002": {
            "csv_folder": r"dataset\chairs-fu002\color_distribution",
            "image_folder": r"dataset\chairs-fu002\processed_images"
        }
    }
    
    for rec in formatted_recommendations:
        item = rec.get("item")
        if not item or "lab_color" not in item:
            continue
        
        # Convert the furniture name to a string and lower-case it.
        furniture_name = str(item.get("name", "")).lower()
        expected_folder = None
        for folder in FOLDER_TO_CSV_AND_IMAGE.keys():
            if folder.lower() in furniture_name:
                expected_folder = folder
                break
        
        # If found, only search in that folder; otherwise, use all folders for the selected room.
        if expected_folder:
            folders_to_check = [expected_folder]
        else:
            folders_to_check = ROOM_TO_FOLDERS.get(selected_room, [])
        
        # Preload CSV color data for each folder to check.
        folder_color_data = {}
        for folder in folders_to_check:
            paths = FOLDER_TO_CSV_AND_IMAGE.get(folder)
            if not paths:
                continue
            csv_folder = paths["csv_folder"]
            color_list = []
            if os.path.exists(csv_folder):
                for filename in os.listdir(csv_folder):
                    if filename.lower().endswith(".csv"):
                        csv_path = os.path.join(csv_folder, filename)
                        try:
                            with open(csv_path, newline='') as csvfile:
                                reader = csv.reader(csvfile)
                                next(reader, None)  # skip header
                                for row in reader:
                                    if row and len(row) >= 2:
                                        hex_color = row[0].strip()
                                        color_list.append(hex_color)
                        except Exception as e:
                            print(f"Error reading CSV file {csv_path}: {e}")
            folder_color_data[folder] = color_list
        
        # Convert the furniture's LabColor (from dict) to a LabColor object.
        lab_dict = item["lab_color"]
        furniture_lab = LabColor(
            lab_l=lab_dict["lab_l"],
            lab_a=lab_dict["lab_a"],
            lab_b=lab_dict["lab_b"]
        )
        
        global_best_delta = float('inf')
        global_best_hex = None
        global_best_folder = None
        
        # Iterate over the folders to check to find the best matching CSV color.
        for folder in folders_to_check:
            color_list = folder_color_data.get(folder, [])
            paths = FOLDER_TO_CSV_AND_IMAGE.get(folder)
            if not paths or not color_list:
                continue
            for hex_color in color_list:
                try:
                    srgb = sRGBColor.new_from_rgb_hex(hex_color)
                    csv_lab = convert_color(srgb, LabColor)
                    delta = delta_e_cie2000(furniture_lab, csv_lab)
                    if delta < global_best_delta:
                        global_best_delta = delta
                        global_best_hex = hex_color
                        global_best_folder = folder
                except Exception as e:
                    print(f"Error converting {hex_color} in folder {folder}: {e}")
                    continue
        
        # Fallback: if no valid color match is found in the chosen folder(s),
        # try the first color from one CSV file in the expected folder.
        if global_best_folder is None and folders_to_check:
            fallback_folder = folders_to_check[0]
            paths = FOLDER_TO_CSV_AND_IMAGE.get(fallback_folder)
            fallback_color_list = []
            csv_folder = paths["csv_folder"]
            if os.path.exists(csv_folder):
                for filename in os.listdir(csv_folder):
                    if filename.lower().endswith(".csv"):
                        csv_path = os.path.join(csv_folder, filename)
                        try:
                            with open(csv_path, newline='') as csvfile:
                                reader = csv.reader(csvfile)
                                next(reader, None)
                                for row in reader:
                                    if row and len(row) >= 2:
                                        hex_color = row[0].strip()
                                        fallback_color_list.append(hex_color)
                                break  # use only the first CSV file
                        except Exception as e:
                            print(f"Error reading fallback CSV file {csv_path}: {e}")
            if fallback_color_list:
                global_best_hex = fallback_color_list[0]
                global_best_folder = fallback_folder
        
        # Final fallback for color: if still no color found, collect fallback colors from all CSVs in the room.
        if global_best_hex is None:
            all_fallback_colors = []
            for folder in ROOM_TO_FOLDERS.get(selected_room, []):
                paths = FOLDER_TO_CSV_AND_IMAGE.get(folder)
                if not paths:
                    continue
                csv_folder = paths["csv_folder"]
                if os.path.exists(csv_folder):
                    for filename in os.listdir(csv_folder):
                        if filename.lower().endswith(".csv"):
                            csv_path = os.path.join(csv_folder, filename)
                            try:
                                with open(csv_path, newline='') as csvfile:
                                    reader = csv.reader(csvfile)
                                    next(reader, None)
                                    for row in reader:
                                        if row and len(row) >= 2:
                                            all_fallback_colors.append(row[0].strip())
                            except Exception as e:
                                print(f"Error reading CSV file {csv_path}: {e}")
            if all_fallback_colors:
                global_best_hex = random.choice(all_fallback_colors)
                global_best_folder = None  # Not tied to a specific folder anymore
            else:
                global_best_hex = "#000000"  # Hard-coded default
        
        rec["closest_color"] = global_best_hex
        
        # Retrieve corresponding image from the processed_images folder.
        paths = None
        if global_best_folder:
            paths = FOLDER_TO_CSV_AND_IMAGE.get(global_best_folder)
        representative_image = None
        if paths:
            image_folder = paths.get("image_folder")
            if image_folder and os.path.exists(image_folder):
                image_files = [f for f in os.listdir(image_folder) if f.lower().endswith((".jpg", ".jpeg", ".png"))]
                if image_files:
                    representative_image = os.path.join(image_folder, random.choice(image_files))
                    representative_image = os.path.normpath(representative_image)
                else:
                    files = os.listdir(image_folder)
                    if files:
                        representative_image = os.path.join(image_folder, random.choice(files))
                        representative_image = os.path.normpath(representative_image)
        
        # Final fallback for image: if no image was found in the expected folder, search through all image folders for the room.
        if not representative_image:
            possible_images = []
            for folder in ROOM_TO_FOLDERS.get(selected_room, []):
                paths = FOLDER_TO_CSV_AND_IMAGE.get(folder)
                if not paths:
                    continue
                img_folder = paths.get("image_folder")
                if img_folder and os.path.exists(img_folder):
                    files = os.listdir(img_folder)
                    if files:
                        possible_images.extend([os.path.join(img_folder, f) for f in files])
            if possible_images:
                representative_image = os.path.normpath(random.choice(possible_images))
        
        # If an image is found, copy it into the result_images directory.
        if representative_image:
            result_images_dir = "result_images"
            os.makedirs(result_images_dir, exist_ok=True)
            dest_image_path = os.path.join(result_images_dir, os.path.basename(representative_image))
            try:
                shutil.copy(representative_image, dest_image_path)
            except Exception as e:
                print(f"Error copying image {representative_image} to {dest_image_path}: {e}")
                dest_image_path = representative_image  # fallback to original if copy fails
            rec["closest_image"] = os.path.normpath(dest_image_path)
        else:
            # As an absolute fallback, assign a default image path.
            rec["closest_image"] = "default.jpg"
    
    return formatted_recommendations
