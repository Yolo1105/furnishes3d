from csv_reader import read_product_info_from_csv

# Ensure the path is correct for your setup
filename = 'Furniture_Style_Recommendation/product_list.csv'
furniture_options, design_styles = read_product_info_from_csv(filename)

def generate_furniture_lists_with_style(budget_min, budget_max, room_type, design_style, priority_furniture=['bed', 'table', 'chair', 'cabinet']):
    furniture_lists = {}
    
    furniture_list = []
    temp_budget = budget_max

    # Iterate over priority furniture types
    for furniture_type in priority_furniture:
        cheapest_option = find_cheapest_option(furniture_options, room_type, furniture_type, design_style, temp_budget)

        if cheapest_option:
            furniture_list.append({'name': cheapest_option[0], 'price': cheapest_option[1]})
            temp_budget -= cheapest_option[1]

    furniture_lists[budget_max] = furniture_list

    return furniture_lists

def find_cheapest_option(furniture_options, room_type, furniture_type, design_style, budget):
    # Filter the furniture options for those matching the design style and under the budget
    filtered_options = [
        (item, price) for item, price in furniture_options[room_type].items() if 
        furniture_type.lower() in item.lower() and price <= budget
    ]
    
    # Sort the filtered options by price and return the cheapest one
    if filtered_options:
        return sorted(filtered_options, key=lambda x: x[1])[0]  # Assuming the structure is (name, price)
    else:
        return None

def find_additional_option(furniture_options, room_type, design_style, budget, purchased_items):
    # Get the list of items that are not in the purchased list and under the budget
    purchased_item_names = {item['name'] for item in purchased_items}
    additional_options = [
        (item, price) for item, price in furniture_options[room_type].items()
        if item not in purchased_item_names and price <= budget
    ]

    # Sort the options by price in ascending order
    if additional_options:
        return sorted(additional_options, key=lambda x: x[1])[0]
    else:
        return None

