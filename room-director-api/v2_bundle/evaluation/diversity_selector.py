"""
Diversity Selector - Selects top-K diverse layouts from candidates.
Ensures all selected layouts are high-quality but different from each other.
"""
import math
from typing import List, Tuple, Dict, Any
from core.furniture import Furniture


class DiverseLayoutSelector:
    """
    Selects diverse layouts using similarity metrics.
    Maximizes score - λ * similarity(best, candidate) for diversity.
    """
    
    def __init__(self, similarity_threshold: float = 0.3, lambda_weight: float = 0.5):
        """
        Initialize selector.
        
        Args:
            similarity_threshold: Maximum similarity allowed between selected layouts
            lambda_weight: Weight for similarity penalty in selection (λ)
        """
        self.similarity_threshold = similarity_threshold
        self.lambda_weight = lambda_weight
    
    def select_top_k(
        self,
        layouts_with_scores: List[Tuple[List[Furniture], float]],
        k: int = 3
    ) -> List[List[Furniture]]:
        """
        Select top K diverse layouts.
        
        Args:
            layouts_with_scores: List of (layout, score) tuples
            k: Number of layouts to select
        
        Returns:
            List of selected layouts (best first, then diverse)
        """
        if not layouts_with_scores:
            return []
        
        # Sort by score (best first)
        sorted_candidates = sorted(layouts_with_scores, key=lambda x: x[1], reverse=True)
        
        if len(sorted_candidates) == 0:
            return []
        
        selected = []
        selected_layouts = []
        
        # Pick best as #1
        best_layout, best_score = sorted_candidates[0]
        selected.append((best_layout, best_score))
        selected_layouts.append(best_layout)
        
        # For remaining slots, pick diverse layouts
        for slot in range(1, min(k, len(sorted_candidates))):
            best_candidate = None
            best_diversity_score = float('-inf')
            
            for layout, score in sorted_candidates:
                if layout in selected_layouts:
                    continue
                
                # Check similarity to all already selected layouts
                max_similarity = max(
                    self._compute_similarity(layout, sel_layout)
                    for sel_layout in selected_layouts
                )
                
                # Skip if too similar
                if max_similarity > self.similarity_threshold:
                    continue
                
                # Diversity score: score - λ * similarity
                diversity_score = score - self.lambda_weight * max_similarity
                
                if diversity_score > best_diversity_score:
                    best_diversity_score = diversity_score
                    best_candidate = (layout, score)
            
            if best_candidate:
                selected.append(best_candidate)
                selected_layouts.append(best_candidate[0])
            else:
                # If no diverse candidate found, pick next best
                for layout, score in sorted_candidates:
                    if layout not in selected_layouts:
                        selected.append((layout, score))
                        selected_layouts.append(layout)
                        break
        
        return [layout for layout, _ in selected]
    
    def _compute_similarity(self, layout1: List[Furniture], layout2: List[Furniture]) -> float:
        """
        Compute similarity between two layouts.
        Returns value in [0, 1] where 0 = identical, 1 = completely different.
        
        Similarity metric:
        - Average distance between corresponding item centers
        - Penalty if same orientation and same zone assignment
        - Normalized to [0, 1]
        """
        if len(layout1) != len(layout2):
            return 1.0  # Different number of items = different
        
        # Create mapping by item type/id
        items1_by_type = {}
        items2_by_type = {}
        
        for item in layout1:
            item_type = item.type
            if item_type not in items1_by_type:
                items1_by_type[item_type] = []
            items1_by_type[item_type].append(item)
        
        for item in layout2:
            item_type = item.type
            if item_type not in items2_by_type:
                items2_by_type[item_type] = []
            items2_by_type[item_type].append(item)
        
        # Match items by type (simple matching)
        total_distance = 0.0
        total_items = 0
        orientation_matches = 0
        
        for item_type in items1_by_type:
            if item_type not in items2_by_type:
                continue
            
            items1_list = items1_by_type[item_type]
            items2_list = items2_by_type[item_type]
            
            # Match items (simple: match by order)
            for i, item1 in enumerate(items1_list):
                if i < len(items2_list):
                    item2 = items2_list[i]
                    
                    # Distance between centers
                    center1_x = item1.x + item1.width / 2
                    center1_y = item1.y + item1.height / 2
                    center2_x = item2.x + item2.width / 2
                    center2_y = item2.y + item2.height / 2
                    
                    distance = math.sqrt(
                        (center1_x - center2_x)**2 + (center1_y - center2_y)**2
                    )
                    total_distance += distance
                    total_items += 1
                    
                    # Check orientation match
                    rot1 = getattr(item1, 'rotation', 0)
                    rot2 = getattr(item2, 'rotation', 0)
                    if abs(rot1 - rot2) < 5:  # Within 5 degrees
                        orientation_matches += 1
        
        if total_items == 0:
            return 1.0
        
        # Normalize distance (assume room diagonal is max distance)
        # For a typical 10x8 room, diagonal ≈ 12.8m
        max_distance = 15.0  # Conservative estimate
        avg_distance = total_distance / total_items
        normalized_distance = min(1.0, avg_distance / max_distance)
        
        # Orientation similarity
        orientation_similarity = orientation_matches / total_items if total_items > 0 else 0.0
        
        # Combined similarity: distance component + orientation penalty
        # Lower distance and same orientation = more similar
        similarity = normalized_distance * 0.7 + (1.0 - orientation_similarity) * 0.3
        
        return similarity

