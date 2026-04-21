import csv
import random

class Node:
    def __init__(self, level, value, weight, bound, includes):
        self.level = level
        self.value = value
        self.weight = weight
        self.bound = bound
        self.includes = includes

def bound(node, n, W, values, weights):
    if node.weight >= W:
        return 0
    else:
        bound_value = node.value
        j = node.level + 1
        total_weight = node.weight
        while j < n and total_weight + weights[j] <= W:
            total_weight += weights[j]
            bound_value += values[j]
            j += 1
        if j < n:
            bound_value += (W - total_weight) * values[j] / weights[j]
        return bound_value

def greedy_initial_solution(values, weights, W, must_include_indices):
    n = len(values)
    indices = sorted(range(n), key=lambda i: values[i] / weights[i], reverse=True)
    total_value = 0
    total_weight = 0
    includes = [0] * n
    
    # Ensuring must-include items are within budget
    for i in must_include_indices:
        if weights[i] > W:
            raise ValueError("One or more must-include items exceed the individual item budget limit.")
        if weights[i] + total_weight <= W:
            includes[i] = 1
            total_weight += weights[i]
            total_value += values[i]

    # Add items as long as they do not exceed the budget
    for i in indices:
        if includes[i] == 0 and weights[i] <= W and total_weight + weights[i] <= W:
            includes[i] = 1
            total_weight += weights[i]
            total_value += values[i]

    return total_value, includes

def knapsack_branch_and_bound(values, weights, W, must_include_indices, initial_solution):
    n = len(values)
    nodes = []
    initial_includes = initial_solution[1]
    initial_weight = sum(weights[i] for i in range(n) if initial_includes[i])
    initial_value = sum(values[i] for i in range(n) if initial_includes[i])
    
    initial_node = Node(-1, initial_value, initial_weight, 0.0, initial_includes)
    initial_node.bound = bound(initial_node, n, W, values, weights)
    nodes.append(initial_node)
    
    max_value = initial_value
    best_items = initial_includes

    while nodes:
        node = nodes.pop()
        if node.level == -1:
            v = Node(0, node.value, node.weight, 0.0, node.includes[:])
        else:
            v = Node(node.level + 1, node.value, node.weight, node.bound, node.includes[:])

        # Only consider including an item if it does not exceed the single item budget limit
        if v.level < n and weights[v.level] <= W:
            v.includes[v.level] = 1
            v.weight += weights[v.level]
            v.value += values[v.level]

            if v.weight <= W and v.value > max_value:
                max_value = v.value
                best_items = v.includes[:]

            v.bound = bound(v, n, W, values, weights)
            if v.bound > max_value:
                nodes.append(v)

        # Prepare the next node to not include the current item
        v = Node(node.level + 1, node.value, node.weight, node.bound, node.includes[:])
        if v.bound > max_value:
            nodes.append(v)

    return max_value, best_items

def read_product_info_from_csv(filename):
    furniture_options = {}
    design_styles = set()
    with open(filename, newline='') as csvfile:
        reader = csv.DictReader(csvfile)
        for row in reader:
            category = row['Category'].lower()
            style = row['Style']
            price = int(row['Price'])
            if category not in furniture_options:
                furniture_options[category] = {}
            furniture_options[category][style] = price
            design_styles.add(style)
    return furniture_options, list(design_styles)

def generate_placeholder_furniture(budget_low, budget_high, style):
    categories = ['sofa', 'table', 'chair']
    furniture_names = [f"{category} ({style})" for category in categories]
    remaining_budget = budget_high

    values = []
    for i in range(len(categories) - 1):
        price = random.randint(budget_low // len(categories), remaining_budget // 2)
        values.append(price)
        remaining_budget -= price

    # Ensure the last item's price is adjusted to fit the remaining budget
    values.append(remaining_budget)

    weights = [1] * len(categories)  # Simplistic assumption for weight

    return furniture_names, values, weights

def main():
    # Introduction
    print("Welcome to our Interior Room Design Optimizer!\n")
    print("Our tool helps you find the perfect balance between style and budget. Here's what you can expect:")
    print("1. Visualization for Beginners: Visualize potential styles to discover what resonates with you.")
    print("2. Templates for the Inspired: Basic templates that serve as a foundation for your unique design.")
    print("3. Budget-Savvy Design: Personalized recommendations that ensure every dollar is well-spent.\n")

    # Room Type Selection
    room_types = ["living room", "bedroom", "dining room", "home office"]
    print("Select the room type:")
    for i, room_type in enumerate(room_types, 1):
        print(f"{i}. {room_type.title()}")
    
    room_type = None
    while room_type is None:
        try:
            user_input = int(input("Enter the number corresponding to the room type: "))
            if 1 <= user_input <= len(room_types):
                room_type = room_types[user_input - 1]
            else:
                print("Invalid number. Please enter a valid number.")
        except ValueError:
            print("Invalid input. Please enter a number.")

    if room_type == "bedroom":
        valid_furniture_types = ["beds", "chairs", "dressers"]
    elif room_type == "living room":
        valid_furniture_types = ["lamps", "sofas", "tables"]
    else:
        valid_furniture_types = []

    # Budget Input
    while True:
        try:
            budget_range = input("Enter your budget range (e.g., 1000-2000): ")
            budget_low, budget_high = map(int, budget_range.split('-'))
            if budget_low > 0 and budget_high > budget_low:
                break
            else:
                print("Budget range should be positive numbers and high should be greater than low.")
        except ValueError:
            print("Invalid input. Please enter a valid budget range.")

    # Read product info from CSV
    filename = 'furniture_prices.csv'
    furniture_options, design_styles = read_product_info_from_csv(filename)

    # Style Selection
    print("\nAvailable design styles:")
    for i, style in enumerate(design_styles, 1):
        print(f"{i}. {style}")
    
    selected_style = None
    while selected_style is None:
        try:
            style_input = int(input("Enter the number corresponding to your preferred style: "))
            if 1 <= style_input <= len(design_styles):
                selected_style = design_styles[style_input - 1]
            else:
                print("Invalid number. Please enter a valid number.")
        except ValueError:
            print("Invalid input. Please enter a number.")

    furniture_names = []
    values = []
    weights = []

    for category in valid_furniture_types:
        if category in furniture_options:
            for style, price in furniture_options[category].items():
                if style == selected_style:
                    furniture_names.append(f"{category} ({style})")
                    values.append(price)
                    weights.append(1)  # Assuming weight is 1 for simplicity

    # Check if any suitable furniture was added
    if not furniture_names:
        print("No suitable furniture found that fits your criteria. Operation terminated.")
        return  # Terminate if no suitable furniture is found

    # Must Include Furniture Input
    must_include_indices = []
    must_include_input = input("\nEnter the numbers of must-include furniture items (comma-separated): ").split(',')
    for item in must_include_input:
        try:
            index = int(item.strip()) - 1
            if 0 <= index < len(furniture_names):
                must_include_indices.append(index)
        except ValueError:
            print("Please enter valid numbers for must-include furniture items.")

    # Run optimization with the available data
    initial_value, initial_includes = greedy_initial_solution(values, weights, budget_high, must_include_indices)
    max_value, best_items = knapsack_branch_and_bound(values, weights, budget_high, must_include_indices, (initial_value, initial_includes))
    selected_items = [furniture_names[i] for i in range(len(best_items)) if best_items[i] == 1]

    # Criteria Display
    print("\nCriteria:")
    print(f"Budget range: ${budget_low} - ${budget_high}")
    print(f"Room type: {room_type}")
    print(f"Selected design style: {selected_style}")

    print(f"\nFurniture that can be purchased within budget range ${budget_low} - ${budget_high}:")
    for item in selected_items:
        item_price = values[furniture_names.index(item)]
        print(f"{item}: ${item_price}")

    print(f"\nTotal value: {max_value}")

if __name__ == "__main__":
    main()

