import random
import math
from color_processing import color_distance
from data_models import Node
from colormath.color_diff import delta_e_cie2000
from fallback_mechanism import fallback_mechanism
from color_processing import calculate_combined_score
from colormath.color_objects import LabColor

def greedy_initial_solution(values, weights, W, must_include_index):
    n = len(values)
    indices = sorted(range(n), key=lambda i: values[i] / weights[i], reverse=True)
    total_value = 0
    total_weight = 0
    includes = [0] * n

    if must_include_index is not None:
        includes[must_include_index] = 1
        total_weight += weights[must_include_index]
        total_value += values[must_include_index]

    for i in indices:
        if includes[i] == 0 and weights[i] <= W and total_weight + weights[i] <= W:
            includes[i] = 1
            total_weight += weights[i]
            total_value += values[i]
            if must_include_index is not None and sum(includes) >= 4:
                break

    return total_value, includes

def knapsack_branch_and_bound(values, weights, W, initial_solution):
    """
    Solves the knapsack problem using the branch-and-bound method.
    """
    n = len(values)
    nodes = []
    loop_counter = 0  

    initial_includes = initial_solution[1]
    initial_weight = sum(weights[i] for i in range(n) if initial_includes[i])
    initial_value = sum(values[i] for i in range(n) if initial_includes[i])

    initial_node = Node(-1, initial_value, initial_weight, 0.0, initial_includes)
    initial_node.bound = initial_node.calculate_bound(n, W, values, weights) 
    nodes.append(initial_node)

    max_value = initial_value
    best_items = initial_includes[:]

    print("DEBUG: Initial max_value:", max_value)
    print("DEBUG: Initial best_items:", best_items)

    while nodes:
        loop_counter += 1
        if loop_counter > 100:  
            print("DEBUG: Loop in `knapsack_branch_and_bound` exceeded 100 iterations. Terminating.")
            break

        
        node = nodes.pop()
        print(f"DEBUG: Popped node: Level {node.level}, Value {node.value}, Weight {node.weight}, Bound {node.bound}")

        
        if node.bound <= max_value:
            print("DEBUG: Skipping node because its bound ({node.bound}) is less than or equal to max_value ({max_value})")
            continue

        
        level = node.level + 1
        if level >= n:  
            print("DEBUG: Skipping node because all levels are explored")
            continue

        include_node = Node(level, node.value, node.weight, 0.0, node.includes[:])
        include_node.includes[level] = 1
        include_node.weight += weights[level]
        include_node.value += values[level]

        if include_node.weight <= W:  
            if include_node.value > max_value:  
                max_value = include_node.value
                best_items = include_node.includes[:]
                print(f"DEBUG: Updated max_value: {max_value}, best_items: {best_items}")

            include_node.bound = include_node.calculate_bound(n, W, values, weights)
            if include_node.bound > max_value:
                nodes.append(include_node)
                print(f"DEBUG: Added include_node with bound {include_node.bound}")

        
        exclude_node = Node(level, node.value, node.weight, 0.0, node.includes[:])
        exclude_node.bound = exclude_node.calculate_bound(n, W, values, weights)
        if exclude_node.bound > max_value:
            nodes.append(exclude_node)
            print(f"DEBUG: Added exclude_node with bound {exclude_node.bound}")

    print("DEBUG: Final max_value:", max_value)
    print("DEBUG: Final best_items:", best_items)

    return max_value, best_items

def genetic_algorithm(
    furniture_candidates, target_color, budget, generations=50, population_size=10,
    weights=None
):
    """
    Genetic algorithm to optimize furniture recommendations with dynamic weights.

    Parameters:
    - furniture_candidates: List of candidate furniture items.
    - target_color: Target LabColor for optimization.
    - budget: Tuple (min_budget, max_budget).
    - generations: Number of generations for the genetic algorithm.
    - population_size: Number of individuals in the population.
    - weights: Dictionary containing weights for lightness, color, price, and bw_ratio.

    Returns:
    - Best combination of furniture items.
    """
    
    if not furniture_candidates:
        raise ValueError("furniture_candidates is empty. Ensure it contains valid data before calling genetic_algorithm.")

    print("DEBUG: Starting genetic algorithm...")
    print(f"DEBUG: furniture_candidates: {len(furniture_candidates)} items available.")

    if weights is None:
        weights = {"lightness": 0.4, "color": 0.4, "price": 0.2, "bw_ratio": 0.1}
        print(f"DEBUG: Using default weights: {weights}")

    
    def fitness_function(individual, target_color, budget, weights):
        """
        Fitness function to evaluate furniture combinations based on weighted scores.

        Parameters:
        - individual: List of furniture items to evaluate.
        - target_color: Target LabColor for optimization.
        - budget: Tuple (min_budget, max_budget).
        - weights: Dictionary containing weights for scoring factors.

        Returns:
        - Combined fitness score for the individual.
        """
        print(f"DEBUG: Evaluating individual: {len(individual)} items.")
        total_score = 0
        for item in individual:
            if isinstance(target_color, LabColor) and isinstance(item["lab_color"], LabColor):
                delta_l = abs(item["lab_color"].lab_l - target_color.lab_l)
                delta_a = abs(item["lab_color"].lab_a - target_color.lab_a)
                delta_b = abs(item["lab_color"].lab_b - target_color.lab_b)
            else:
                raise TypeError(f"Invalid LabColor: target_color={target_color}, item_lab_color={item.get('lab_color')}")

            combined_score = calculate_combined_score(
                [item], target_color, budget,
                w_lightness=weights["lightness"],
                w_color=weights["color"],
                w_price=weights["price"],
                w_bw_ratio=weights["bw_ratio"]
            )[0]["combined_score"]
            total_score += combined_score
        avg_score = total_score / len(individual)
        print(f"DEBUG: Fitness score calculated: {avg_score:.4f}")
        return avg_score

    
    print("DEBUG: Validating furniture candidates...")
    furniture_candidates = [
        item for item in furniture_candidates
        if 'price' in item and isinstance(item['price'], (int, float)) and
        'lab_color' in item and isinstance(item['lab_color'], LabColor)
    ]

    
    if not furniture_candidates:
        print("DEBUG: No valid furniture_candidates after validation.")
        fallback_params = {
            "budget": None,
            "target_color": target_color,
            "brightness_target": 50,
            "proportion_target": 0.5
        }
        return fallback_mechanism([], fallback_params)

    print(f"DEBUG: {len(furniture_candidates)} valid candidates found after filtering.")

    try:
        print("DEBUG: Initializing population...")
        population = [
            random.sample(furniture_candidates, k=random.randint(1, max(1, len(furniture_candidates))))
            for _ in range(population_size)
        ]
        print(f"DEBUG: Population initialized with {population_size} individuals.")
    except ValueError as e:
        raise ValueError(f"Failed to initialize population: {e}. Ensure furniture_candidates is not empty.")

    loop_counter = 0

    for generation in range(generations):
        print(f"DEBUG: Generation {generation + 1}/{generations}, Population Size: {len(population)}")
        loop_counter += 1

        if loop_counter > 10:
            print("DEBUG: Loop in `genetic_algorithm` exceeded 10 generations. Terminating.")
            break

        print("DEBUG: Calculating fitness scores...")
        fitness_scores = []
        for individual in population:
            if not all('lab_color' in item for item in individual):
                print(f"ERROR: Invalid individual detected: {individual}")
                raise ValueError("Invalid individual in genetic algorithm population.")

            fitness_scores.append((individual, fitness_function(individual, target_color, budget, weights)))
        
        fitness_scores.sort(key=lambda x: x[1], reverse=True)
        print(f"DEBUG: Top fitness score this generation: {fitness_scores[0][1]:.4f}")

        parents = [individual for individual, _ in fitness_scores[:population_size // 2]]

        print("DEBUG: Performing crossover and mutation...")
        new_population = parents[:]
        while len(new_population) < population_size:
            parent1, parent2 = random.sample(parents, 2)

            child = random.sample(parent1 + parent2, k=random.randint(1, len(parent1 + parent2)))
            
            if random.random() < 0.1:
                mutated_item = random.choice(furniture_candidates)
                if mutated_item not in child:
                    child.append(mutated_item)

            new_population.append(child)

        population = new_population

    
    print("DEBUG: Evaluating final generation...")
    best_individual = max(population, key=lambda x: fitness_function(x, target_color, budget, weights))
    best_score = fitness_function(best_individual, target_color, budget, weights)
    print(f"DEBUG: Best individual selected with score: {best_score:.4f}")

    # Return the best individual with scores
    return [{"item": best_item, "combined_score": best_score} for best_item in best_individual]

def simulated_annealing_preference(
    furniture_candidates, target_color, initial_temp=1000, cooling_rate=0.95, max_iterations=100,
    weights=None
):
    """
    Simulated Annealing to optimize furniture preferences based on multiple factors.

    Parameters:
    - furniture_candidates: List of candidate furniture items.
    - target_color: Target LabColor for optimization.
    - initial_temp: Initial temperature for the annealing process.
    - cooling_rate: Cooling rate for temperature decay.
    - max_iterations: Maximum number of iterations.
    - weights: Dictionary containing weights for lightness, color, price, and bw_ratio.

    Returns:
    - Best furniture item.
    """
    
    if not furniture_candidates:
        fallback_params = {
            "budget": None,
            "target_color": target_color,
            "brightness_target": 50,  
            "proportion_target": 0.5  
        }
        return fallback_mechanism(furniture_candidates, target_params=fallback_params)

    
    if weights is None:
        weights = {"lightness": 0.4, "color": 0.4, "price": 0.2, "bw_ratio": 0.1}

    print(f"DEBUG: Using weights: {weights}")

    def objective_function(furniture_item):
        """
        Objective function: Calculate a score for a single furniture item.
        """
        if "color" not in furniture_item or furniture_item["color"] is None:
            print(f"DEBUG: Invalid furniture item: {furniture_item}")
            return float("-inf")  

        
        combined_score = calculate_combined_score(
            [furniture_item], target_color, (0, float("inf")),
            w_lightness=weights["lightness"],
            w_color=weights["color"],
            w_price=weights["price"],
            w_bw_ratio=weights["bw_ratio"]
        )[0]["combined_score"]
        return combined_score

    
    valid_candidates = [item for item in furniture_candidates if "color" in item and item["color"] is not None]

    
    if not valid_candidates:
        fallback_params = {
            "budget": None,
            "target_color": target_color,
            "brightness_target": 50,
            "proportion_target": 0.5
        }
        return fallback_mechanism(furniture_candidates, target_params=fallback_params)

    print(f"DEBUG: {len(valid_candidates)} valid candidates available.")

    
    current_solution = random.choice(valid_candidates)
    current_score = objective_function(current_solution)

    best_solution = current_solution
    best_score = current_score

    temp = initial_temp

    print("DEBUG: Starting simulated annealing...")

    for iteration in range(max_iterations):
        print(f"DEBUG: Iteration {iteration + 1}/{max_iterations}, Temperature: {temp:.2f}")

        
        if temp <= 1:
            print("DEBUG: Temperature threshold reached. Stopping iterations.")
            break

        
        new_solution = random.choice(valid_candidates)
        new_score = objective_function(new_solution)

        
        delta_score = new_score - current_score
        acceptance_prob = math.exp(delta_score / temp) if delta_score < 0 else 1

        print(f"DEBUG: Current Score: {current_score:.4f}, New Score: {new_score:.4f}, Acceptance Probability: {acceptance_prob:.4f}")

        
        if acceptance_prob > random.random():
            current_solution = new_solution
            current_score = new_score
            print("DEBUG: Accepted new solution.")

            
            if new_score > best_score:
                best_solution = new_solution
                best_score = new_score
                print("DEBUG: New best solution found.")

        
        temp *= cooling_rate

    print(f"DEBUG: Best solution score: {best_score:.4f}")

    
    return [{
        "item": best_solution,
        "combined_score": best_score
    }]


def genetic_algorithm_budget(furniture_candidates, target_color, budget, generations=50, population_size=10):
    """
    Genetic algorithm to optimize furniture selection based on budget and target color.
    
    Parameters:
    - furniture_candidates: List of candidate furniture items.
    - target_color: Target LabColor for optimization.
    - budget: Tuple (min_budget, max_budget).
    - generations: Number of generations for the genetic algorithm.
    - population_size: Number of individuals in the population.
    
    Returns:
    - Best furniture combination.
    """

    if not furniture_candidates:
        raise ValueError("furniture_candidates is empty. Ensure it contains valid data before calling genetic_algorithm.")

    print(f"DEBUG: furniture_candidates: {furniture_candidates}")

    def fitness_function(data, target_color, budget, mode="individual"):
        """
        General fitness function.
        Modes:
            - "individual": Evaluate individual furniture items based on color and price.
            - "combination": Evaluate furniture combinations based on total price and quantity.
        """
        print(f"DEBUG: Data passed to fitness_function: {data}")

        if mode == "individual":
            if not target_color or not budget:
                raise ValueError("Target color and budget are required for individual mode.")
            delta_e = color_distance(data['color'], target_color)
            color_score = 1 / (1 + delta_e)
            price_score = 1 - abs(data['price'] - sum(budget) / 2) / (budget[1] - budget[0])
            return 0.3 * color_score + 0.7 * price_score

        elif mode == "combination":
            if not budget:
                raise ValueError("Budget is required for combination mode.")
            total_price = sum(item.get('price', 0) for item in data)
            if total_price > budget[1]:
                return -1  
            return total_price + 100 * len(data)  

        else:
            raise ValueError(f"Unknown mode: {mode}")

    furniture_candidates = [
        item for item in furniture_candidates if 'price' in item and 'color' in item
    ]

    try:
        population = [
            random.sample(furniture_candidates, k=random.randint(1, max(1, len(furniture_candidates))))
            for _ in range(population_size)
        ]
    except ValueError as e:
        raise ValueError(f"Failed to initialize population: {e}. Ensure furniture_candidates is not empty.")

    loop_counter = 0
    for generation in range(generations):
        loop_counter += 1
        if loop_counter > 10:
            print(f"DEBUG: Loop in `genetic_algorithm` exceeded 10 generations. Terminating.")
            break

        print(f"DEBUG: Generation {generation}, Population Size: {len(population)}")

        fitness_scores = [
            (individual, fitness_function(individual, target_color, budget, mode="combination"))
            for individual in population
        ]
        fitness_scores.sort(key=lambda x: x[1], reverse=True)

        parents = [individual for individual, score in fitness_scores[:population_size // 2]]

        new_population = parents[:]
        while len(new_population) < population_size:
            parent1, parent2 = random.sample(parents, 2)
            child = random.sample(parent1 + parent2, k=random.randint(1, max(1, len(furniture_candidates))))
            child = [item for item in child if 'price' in item and 'color' in item]

            if random.random() < 0.1:
                mutated_item = random.choice(furniture_candidates)
                if mutated_item not in child:
                    child.append(mutated_item)

            new_population.append(child)

        population = new_population

    best_individual = max(population, key=lambda x: fitness_function(x, target_color, budget, mode="combination"))
    return best_individual