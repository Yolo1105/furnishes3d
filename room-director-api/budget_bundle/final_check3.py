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

def greedy_initial_solution(values, weights, W, must_include_index):
    n = len(values)
    indices = sorted(range(n), key=lambda i: values[i] / weights[i], reverse=True)
    total_value = 0
    total_weight = 0
    includes = [0] * n
    
    if must_include_index is not None:
        if weights[must_include_index] > W:
            raise ValueError("The must-include item exceeds the individual item budget limit.")
        includes[must_include_index] = 1
        total_weight += weights[must_include_index]
        total_value += values[must_include_index]
        print(f"Greedy initial solution includes must-include item: {must_include_index}, total_weight: {total_weight}, total_value: {total_value}")

    for i in indices:
        if includes[i] == 0 and weights[i] <= W and total_weight + weights[i] <= W:
            includes[i] = 1
            total_weight += weights[i]
            total_value += values[i]
            print(f"Greedy initial solution includes item: {i}, total_weight: {total_weight}, total_value: {total_value}")

            if must_include_index is not None and sum(includes) >= 4:
                break

    return total_value, includes

def knapsack_branch_and_bound(values, weights, W, initial_solution):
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

    print(f"Initial node: {initial_node}")

    iteration_count = 0
    max_iterations = 1000  # Maximum iterations to prevent getting stuck

    while nodes:
        if iteration_count >= max_iterations:
            print("Knapsack algorithm did not converge, falling back to random selection.")
            return None, None

        node = nodes.pop()
        iteration_count += 1
        print(f"Processing node at level {node.level}, value {node.value}, weight {node.weight}, bound {node.bound}")
        if node.level == -1:
            v = Node(0, node.value, node.weight, 0.0, node.includes[:])
        else:
            v = Node(node.level + 1, node.value, node.weight, node.bound, node.includes[:])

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

        v = Node(node.level + 1, node.value, node.weight, node.bound, node.includes[:])
        if v.bound > max_value:
            nodes.append(v)

    print(f"Knapsack branch and bound result: max_value: {max_value}, best_items: {best_items}")

    return max_value, best_items

def read_product_info_from_csv(filename):
    furniture_options = []
    design_styles = set()
    
    with open(filename, newline='') as csvfile:
        reader = csv.DictReader(csvfile)
        for row in reader:
            category = row['Category']
            style = row['Style']
            price = int(row['Price'])
            furniture_options.append({'Category': category, 'Style': style, 'Price': price})
            design_styles.add(style)
    
    return furniture_options, sorted(design_styles)

def generate_valid_combination(lowest_budget, highest_budget, furniture_options):
    attempts = 0
    max_attempts = 1000  

    while attempts < max_attempts:
        selected_items = random.sample(furniture_options, 3)
        total = sum(item['Price'] for item in selected_items)
        if lowest_budget <= total <= highest_budget:
            return selected_items
        attempts += 1

    print("Could not find a valid combination of prices within the specified budget range.")
    return []

def generate_random_prices_within_budget(lowest_budget, highest_budget):
    while True:
        prices = [random.randint(100, highest_budget // 2) for _ in range(3)]
        if lowest_budget <= sum(prices) <= highest_budget:
            return prices

def main():
    print("Welcome to our Interior Room Design Optimizer!\n")
    print("Our tool helps you find the perfect balance between style and budget. Here's what you can expect:")
    print("1. Visualization for Beginners: Visualize potential styles to discover what resonates with you.")
    print("2. Templates for the Inspired: Basic templates that serve as a foundation for your unique design.")
    print("3. Budget-Savvy Design: Personalized recommendations that ensure every dollar is well-spent.\n")

    room_types = ["Living room", "Bedroom"]
    print("Select the room type:")
    for i, selected_room_type in enumerate(room_types, 1):
        print(f"{i}. {selected_room_type.title()}")

    selected_room_type = None
    while selected_room_type is None:
        try:
            user_input = int(input("Enter the number corresponding to the room type: "))
            if 1 <= user_input <= len(room_types):
                selected_room_type = room_types[user_input - 1]
            else:
                print("Invalid number. Please enter a valid number.")
        except ValueError:
            print("Invalid input. Please enter a number.")

    if selected_room_type == "Bedroom":
        valid_furniture_types = ["beds", "chairs", "dressers"]
    elif selected_room_type == "Living room":
        valid_furniture_types = ["lamps", "sofas", "tables"]
    else:
        valid_furniture_types = []

    filename = 'furniture.csv'
    furniture_options, design_styles = read_product_info_from_csv(filename)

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

    while True:
        try:
            budget_range = input("Enter your budget range (e.g., 1000-2000): ")
            lowest_budget, highest_budget = map(int, budget_range.split('-'))
            if lowest_budget > 0 and highest_budget > lowest_budget:
                break
            else:
                print("Budget range should be positive numbers and high should be greater than low.")
        except ValueError:
            print("Invalid input. Please enter a valid budget range.")

    valid_options = [item for item in furniture_options if item['Category'] in valid_furniture_types and item['Style'] == selected_style]

    # Initialize must_include_price and must_include_category to None in case there is no must-include item
    must_include_price = 0
    must_include_category = None

    must_include_response = input("Do you have any must-include furniture item? (yes/no): ").strip().lower()

    must_include_item = None
    must_include_index = None
    if must_include_response == "yes":
        while True:
            must_include_category = input("Enter the category of must-include furniture item: ").strip().lower()
            must_include_price = int(input("Enter the price of the must-include furniture item (0-10000, enter 0 if you don't care about price): ").strip())

            if must_include_price < 0 or must_include_price > 10000:
                print("Invalid price. Please enter a price between 0 and 10000.")
                continue

            valid_category = any(item['Category'].lower() == must_include_category for item in valid_options)
            if not valid_category:
                print(f"Invalid category. Available categories are: {set(item['Category'] for item in valid_options)}")
                continue

            if must_include_price == 0:
                must_include_item = next((item for item in valid_options if item['Category'].lower() == must_include_category), None)
            else:
                must_include_item = next((item for item in valid_options if item['Category'].lower() == must_include_category and item['Price'] == must_include_price), None)

            if must_include_item is not None:
                must_include_index = valid_options.index(must_include_item)
                print(f"Must-include furniture item found: {must_include_item}")
                break
            else:
                print("Must-include furniture item not found. Please enter the details again.")

    selected_items = []

    if must_include_index is not None:
        initial_solution = greedy_initial_solution(
            [item['Price'] for item in valid_options],
            [1] * len(valid_options),
            highest_budget,
            must_include_index
        )

        max_value, best_items = knapsack_branch_and_bound(
            [item['Price'] for item in valid_options],
            [1] * len(valid_options),
            highest_budget,
            initial_solution
        )

        if max_value is None:
            print("Greedy algorithm does not work, falling back to random selection.")
            selected_items = generate_valid_combination(lowest_budget, highest_budget, valid_options)
        else:
            selected_items = [valid_options[i] for i in range(len(best_items)) if best_items[i] == 1]

            if must_include_item is not None:
                selected_items = [must_include_item] + [item for item in selected_items if item != must_include_item]
                selected_items = selected_items[:4]

    print("\nCriteria:")
    print(f"Budget range: ${lowest_budget} - ${highest_budget}")

    print(f"\nFurniture that fit within budget range ${lowest_budget} - ${highest_budget}:")

    if must_include_index is None:
        selected_items = generate_valid_combination(lowest_budget, (highest_budget - must_include_price), valid_options)
        if not selected_items:
            selected_prices = generate_random_prices_within_budget(lowest_budget, (highest_budget - must_include_price))
            selected_items = [{'Category': random.choice(valid_furniture_types), 'Style': selected_style, 'Price': price} for price in selected_prices]

    if must_include_category:
        print("Must include Furniture:", str(must_include_category), "$", str(must_include_price))

    for i, item in enumerate(selected_items, 1):
        print(f"Furniture {i}: {item['Category']} ({item['Style']}): ${item['Price']}")

    print(f"\nTotal value: {sum(item['Price'] for item in selected_items) + (must_include_price)}")

if __name__ == "__main__":
    main()
