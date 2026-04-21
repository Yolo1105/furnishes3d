class Node:
    def __init__(self, level, value, weight, bound, includes):
        self.level = level
        self.value = value
        self.weight = weight
        self.bound = bound
        self.includes = includes

    def calculate_bound(self, n, W, values, weights):
        """
        Calculate the upper bound (potential maximum value) for this node.

        Parameters:
        - n: Total number of items
        - W: Maximum weight capacity of the knapsack
        - values: List of item values
        - weights: List of item weights

        Returns:
        - The upper bound for the current node.
        """
        if self.weight >= W:
            return 0

        bound_value = self.value
        total_weight = self.weight
        j = self.level + 1
        
        while j < n and total_weight + weights[j] <= W:
            total_weight += weights[j]
            bound_value += values[j]
            j += 1
        
        if j < n:
            bound_value += (W - total_weight) * values[j] / weights[j]

        return bound_value