"""Scope Selector - UI for defining modification scope"""
from generation.modification_scope import ModificationScope, ScopeType, BoundaryBehavior
from typing import Dict, Any, List, Tuple, Optional


class ScopeSelector:
    """Helper for selecting modification scope"""
    
    @staticmethod
    def create_global_scope() -> ModificationScope:
        """Create global scope (entire room)"""
        return ModificationScope(scope_type=ScopeType.GLOBAL)
    
    @staticmethod
    def create_regional_scope(
        x: float, y: float, width: float, height: float,
        boundary_behavior: BoundaryBehavior = BoundaryBehavior.FIXED
    ) -> ModificationScope:
        """Create regional scope (bounding box)"""
        return ModificationScope(
            scope_type=ScopeType.REGIONAL,
            bounding_box=(x, y, width, height),
            boundary_behavior=boundary_behavior
        )
    
    @staticmethod
    def create_item_list_scope(item_ids: List[str]) -> ModificationScope:
        """Create item list scope (specific items)"""
        return ModificationScope(
            scope_type=ScopeType.ITEM_LIST,
            item_ids=item_ids
        )
    
    @staticmethod
    def create_zone_scope(zone_name: str) -> ModificationScope:
        """Create zone scope (named zone from room config)"""
        return ModificationScope(
            scope_type=ScopeType.ZONE,
            zone_name=zone_name
        )





