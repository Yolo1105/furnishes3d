"""Temporary Session - Manages temporary arrangements"""
from typing import List, Dict, Any, Optional
from core.furniture import Furniture, FurnitureStatus
from interfaces.layout_exporter import LayoutExporter
import copy


class TemporarySession:
    """Manages temporary layout arrangements"""
    
    def __init__(self, baseline_layout: List[Furniture]):
        """Initialize temporary session with baseline"""
        self.baseline_layout = copy.deepcopy(baseline_layout)
        self.current_layout = copy.deepcopy(baseline_layout)
        self.temporary_items: List[str] = []  # IDs of temporary items
        self.hidden_items: List[str] = []  # IDs of hidden items
    
    def add_temporary_item(self, item: Furniture):
        """Add temporary item"""
        self.current_layout.append(item)
        self.temporary_items.append(item.id)
    
    def hide_item(self, item_id: str):
        """Hide an item (store away)"""
        if item_id not in self.hidden_items:
            self.hidden_items.append(item_id)
            # Mark as hidden in layout
            item = next((f for f in self.current_layout if f.id == item_id), None)
            if item:
                item.status = FurnitureStatus.REMOVING
    
    def restore_baseline(self) -> List[Furniture]:
        """Restore to baseline layout"""
        self.current_layout = copy.deepcopy(self.baseline_layout)
        self.temporary_items.clear()
        self.hidden_items.clear()
        return self.current_layout
    
    def show_diff(self) -> Dict[str, Any]:
        """Show what changed from baseline"""
        return LayoutExporter.generate_diff(self.baseline_layout, self.current_layout)
    
    def commit_to_baseline(self):
        """Make current layout the new baseline"""
        self.baseline_layout = copy.deepcopy(self.current_layout)
        self.temporary_items.clear()
        self.hidden_items.clear()





