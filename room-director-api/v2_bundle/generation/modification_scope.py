"""Modification Scope - Defines local optimization regions"""
from enum import Enum
from typing import List, Tuple, Optional, Dict, Any
from dataclasses import dataclass


class ScopeType(Enum):
    """Types of modification scope"""
    GLOBAL = "global"
    REGIONAL = "regional"
    ITEM_LIST = "item_list"
    ZONE = "zone"


class BoundaryBehavior(Enum):
    """How boundaries behave"""
    FIXED = "fixed"
    SOFT_ANCHOR = "soft_anchor"
    FLEXIBLE = "flexible"


@dataclass
class ModificationScope:
    """Defines scope for layout modifications"""
    scope_type: ScopeType
    boundary_behavior: BoundaryBehavior = BoundaryBehavior.FIXED
    
    # For REGIONAL scope
    bounding_box: Optional[Tuple[float, float, float, float]] = None  # x, y, width, height
    polygon: Optional[List[Tuple[float, float]]] = None
    
    # For ITEM_LIST scope
    item_ids: Optional[List[str]] = None
    
    # For ZONE scope
    zone_name: Optional[str] = None
    
    def contains_item(self, item_id: str, item_x: float, item_y: float, item_w: float, item_h: float) -> bool:
        """Check if item is within scope"""
        if self.scope_type == ScopeType.GLOBAL:
            return True
        
        if self.scope_type == ScopeType.ITEM_LIST:
            return item_id in (self.item_ids or [])
        
        if self.scope_type == ScopeType.REGIONAL:
            if self.bounding_box:
                bx, by, bw, bh = self.bounding_box
                item_center_x = item_x + item_w / 2
                item_center_y = item_y + item_h / 2
                return (bx <= item_center_x <= bx + bw and
                       by <= item_center_y <= by + bh)
            # Could add polygon check here
        
        if self.scope_type == ScopeType.ZONE:
            # Would need zone definitions from room config
            pass
        
        return False





