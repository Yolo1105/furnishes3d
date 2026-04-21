"""
Aesthetic Scorer - Scores layouts based on design principles.

Phase 6: Balance, symmetry, alignment, breathing room, proportion.
"""

from typing import Dict, List, Optional, Tuple, Any
from core.furniture import Furniture
import math


class AestheticScorer:
    """Scores layouts based on aesthetic principles"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize with room configuration"""
        self.room_config = room_config
        self.room_w = room_config.get("room_width", 10)
        self.room_h = room_config.get("room_height", 8)
        self.room_center = (self.room_w / 2, self.room_h / 2)
    
    def calculate_balance_score(self, placed_furniture: List[Furniture]) -> float:
        """
        Calculate visual weight balance across the room.
        
        Returns:
            Score from 0.0 (unbalanced) to 1.0 (balanced)
        """
        if not placed_furniture:
            return 1.0
        
        # Calculate visual weight (based on size and type)
        total_weight = 0.0
        weighted_x = 0.0
        weighted_y = 0.0
        
        for furn in placed_furniture:
            # Visual weight = area * type_multiplier
            area = furn.width * furn.height
            
            # Type multipliers (larger furniture has more visual weight)
            type_multipliers = {
                'bed': 1.5,
                'sofa': 1.5,
                'wardrobe': 1.3,
                'desk': 1.2,
                'table': 1.2,
                'bookshelf': 1.1,
                'chair': 0.8,
                'nightstand': 0.6,
                'coffee_table': 0.7
            }
            
            multiplier = type_multipliers.get(furn.type, 1.0)
            weight = area * multiplier
            
            center_x = furn.x + furn.width / 2
            center_y = furn.y + furn.height / 2
            
            total_weight += weight
            weighted_x += center_x * weight
            weighted_y += center_y * weight
        
        if total_weight == 0:
            return 1.0
        
        # Calculate center of visual weight
        cog_x = weighted_x / total_weight
        cog_y = weighted_y / total_weight
        
        # Distance from room center
        distance_from_center = math.sqrt(
            (cog_x - self.room_center[0])**2 +
            (cog_y - self.room_center[1])**2
        )
        
        # Normalize by room diagonal
        room_diagonal = math.sqrt(self.room_w**2 + self.room_h**2)
        normalized_distance = distance_from_center / room_diagonal
        
        # Score: closer to center = better
        balance_score = 1.0 - min(normalized_distance, 1.0)
        
        return balance_score
    
    def calculate_symmetry_score(self, placed_furniture: List[Furniture]) -> float:
        """
        Calculate symmetry score for paired furniture.
        
        Returns:
            Score from 0.0 (asymmetric) to 1.0 (symmetric)
        """
        # Find pairs that should be symmetric
        pairs = {
            'nightstand': 'bed',
            'chair': 'table',
            'lamp': 'sofa'
        }
        
        symmetry_score = 1.0
        pair_count = 0
        
        for pair_type, anchor_type in pairs.items():
            anchors = [f for f in placed_furniture if f.type == anchor_type]
            pairs_found = [f for f in placed_furniture if f.type == pair_type]
            
            if anchors and pairs_found:
                anchor = anchors[0]  # Use first anchor
                anchor_center_x = anchor.x + anchor.width / 2
                anchor_center_y = anchor.y + anchor.height / 2
                
                # Check if pairs are symmetric around anchor
                if len(pairs_found) == 2:
                    # Two items should be symmetric
                    p1 = pairs_found[0]
                    p2 = pairs_found[1]
                    
                    p1_center_x = p1.x + p1.width / 2
                    p2_center_x = p2.x + p2.width / 2
                    
                    # Check horizontal symmetry
                    dist1 = abs(p1_center_x - anchor_center_x)
                    dist2 = abs(p2_center_x - anchor_center_x)
                    
                    if abs(dist1 - dist2) < 0.3:  # Within 30cm
                        symmetry_score += 0.2
                    else:
                        symmetry_score -= 0.1
                    
                    pair_count += 1
        
        if pair_count > 0:
            symmetry_score = max(0.0, min(1.0, symmetry_score / pair_count))
        else:
            symmetry_score = 0.5  # Neutral if no pairs
        
        return symmetry_score
    
    def calculate_alignment_score(self, placed_furniture: List[Furniture]) -> float:
        """
        Calculate alignment score (furniture aligned on common axes).
        
        Returns:
            Score from 0.0 (misaligned) to 1.0 (well-aligned)
        """
        if len(placed_furniture) < 2:
            return 1.0
        
        # Check alignment on X and Y axes
        x_positions = [f.x for f in placed_furniture]
        y_positions = [f.y for f in placed_furniture]
        
        # Group positions that are close (within 0.3m)
        x_groups = self._group_positions(x_positions, threshold=0.3)
        y_groups = self._group_positions(y_positions, threshold=0.3)
        
        # Score based on how many items are aligned
        max_x_group = max(len(group) for group in x_groups) if x_groups else 1
        max_y_group = max(len(group) for group in y_groups) if y_groups else 1
        
        x_alignment = max_x_group / len(placed_furniture)
        y_alignment = max_y_group / len(placed_furniture)
        
        alignment_score = (x_alignment + y_alignment) / 2.0
        
        return alignment_score
    
    def _group_positions(self, positions: List[float], threshold: float) -> List[List[float]]:
        """Group positions that are within threshold"""
        groups = []
        used = set()
        
        for i, pos in enumerate(positions):
            if i in used:
                continue
            
            group = [pos]
            used.add(i)
            
            for j, other_pos in enumerate(positions):
                if j not in used and abs(pos - other_pos) < threshold:
                    group.append(other_pos)
                    used.add(j)
            
            groups.append(group)
        
        return groups
    
    def calculate_breathing_room_score(self, placed_furniture: List[Furniture]) -> float:
        """
        Calculate breathing room score (room center should be relatively clear).
        
        Returns:
            Score from 0.0 (cramped) to 1.0 (open)
        """
        # Check if room center is clear
        center_clearance = self._calculate_center_clearance(placed_furniture)
        
        # Ideal clearance is about 1/3 of room size
        ideal_clearance = min(self.room_w, self.room_h) / 3.0
        
        if center_clearance >= ideal_clearance:
            return 1.0
        else:
            # Score based on how close to ideal
            return center_clearance / ideal_clearance
    
    def _calculate_center_clearance(self, placed_furniture: List[Furniture]) -> float:
        """Calculate minimum distance from room center to furniture"""
        if not placed_furniture:
            return float('inf')
        
        min_distance = float('inf')
        
        for furn in placed_furniture:
            # Distance from center to furniture edge
            furn_center_x = furn.x + furn.width / 2
            furn_center_y = furn.y + furn.height / 2
            
            distance = math.sqrt(
                (furn_center_x - self.room_center[0])**2 +
                (furn_center_y - self.room_center[1])**2
            )
            
            # Subtract furniture radius
            furn_radius = math.sqrt(furn.width**2 + furn.height**2) / 2
            clearance = distance - furn_radius
            
            min_distance = min(min_distance, clearance)
        
        return max(0.0, min_distance)
    
    def calculate_proportion_score(self, placed_furniture: List[Furniture]) -> float:
        """
        Calculate proportion score (furniture size relative to room).
        
        Returns:
            Score from 0.0 (poor proportion) to 1.0 (good proportion)
        """
        if not placed_furniture:
            return 1.0
        
        room_area = self.room_w * self.room_h
        furniture_area = sum(f.width * f.height for f in placed_furniture)
        
        # Ideal furniture coverage is 30-50% of room
        coverage_ratio = furniture_area / room_area
        
        if 0.3 <= coverage_ratio <= 0.5:
            return 1.0
        elif coverage_ratio < 0.3:
            # Too sparse
            return coverage_ratio / 0.3
        else:
            # Too crowded
            return max(0.0, 1.0 - (coverage_ratio - 0.5) / 0.5)
    
    def calculate_overall_aesthetic_score(self, placed_furniture: List[Furniture]) -> float:
        """
        Calculate overall aesthetic score.
        
        Returns:
            Combined score from 0.0 to 1.0
        """
        balance = self.calculate_balance_score(placed_furniture)
        symmetry = self.calculate_symmetry_score(placed_furniture)
        alignment = self.calculate_alignment_score(placed_furniture)
        breathing_room = self.calculate_breathing_room_score(placed_furniture)
        proportion = self.calculate_proportion_score(placed_furniture)
        
        # Weighted average
        overall = (
            0.25 * balance +
            0.20 * symmetry +
            0.15 * alignment +
            0.20 * breathing_room +
            0.20 * proportion
        )
        
        return overall
    
    def score_candidate_aesthetic(
        self,
        candidate_x: float,
        candidate_y: float,
        furniture_width: float,
        furniture_height: float,
        placed_furniture: List[Furniture]
    ) -> float:
        """
        Score how a candidate position affects aesthetic quality.
        
        Returns:
            Aesthetic score (higher = better)
        """
        # Create temporary furniture
        temp_furniture = Furniture(
            id="temp",
            x=candidate_x,
            y=candidate_y,
            width=furniture_width,
            height=furniture_height,
            type="temp",
            rotation=0
        )
        
        temp_placed = placed_furniture + [temp_furniture]
        
        # Calculate aesthetic score with temporary furniture
        score = self.calculate_overall_aesthetic_score(temp_placed)
        
        return score


def example_usage():
    """Example of aesthetic scoring"""
    room_config = {
        "room_width": 10,
        "room_height": 8
    }
    
    scorer = AestheticScorer(room_config)
    
    from core.furniture import Furniture
    placed = [
        Furniture(id="bed1", x=3, y=2, width=2, height=1.5, type="bed", rotation=0),
        Furniture(id="night1", x=1.5, y=2.5, width=0.5, height=0.5, type="nightstand", rotation=0),
        Furniture(id="night2", x=5.5, y=2.5, width=0.5, height=0.5, type="nightstand", rotation=0)
    ]
    
    score = scorer.calculate_overall_aesthetic_score(placed)
    print(f"Overall aesthetic score: {score:.2f}")


if __name__ == "__main__":
    example_usage()





