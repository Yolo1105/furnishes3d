"""Purpose Transition Planner - Plans room purpose transitions"""
from typing import Dict, List, Any, Optional, Optional
from dataclasses import dataclass
from core.furniture import Furniture, FurnitureStatus
from transitions.purpose_templates import PurposeTemplates
import yaml
from pathlib import Path


@dataclass
class TransitionPlan:
    """A room purpose transition plan"""
    from_purpose: str
    to_purpose: str
    items_to_keep: List[Dict[str, Any]]
    items_to_remove: List[str]
    items_to_add: List[Dict[str, Any]]
    items_to_relocate: List[Dict[str, Any]]
    phased_steps: List[Dict[str, Any]]


class PurposeTransitionPlanner:
    """Plans room purpose transitions"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize transition planner"""
        self.room_config = room_config
        self.templates = PurposeTemplates()
    
    def plan_transition(
        self,
        current_layout: List[Furniture],
        from_purpose: str,
        to_purpose: str
    ) -> TransitionPlan:
        """Plan transition between room purposes"""
        # Get requirements for both purposes
        from_requirements = self.templates.get_requirements(from_purpose)
        to_requirements = self.templates.get_requirements(to_purpose)
        
        # Analyze current layout
        current_items = {f.type: f for f in current_layout}
        
        # Determine what to keep, remove, add, relocate
        items_to_keep = []
        items_to_remove = []
        items_to_add = []
        items_to_relocate = []
        
        # Items to keep (in both purposes)
        for item_type in from_requirements.get("required", []):
            if item_type in to_requirements.get("required", []):
                if item_type in current_items:
                    items_to_keep.append({
                        "item_id": current_items[item_type].id,
                        "type": item_type,
                        "modifications": []
                    })
        
        # Items to remove (only in from_purpose)
        for item_type in from_requirements.get("required", []):
            if item_type not in to_requirements.get("required", []):
                if item_type in current_items:
                    items_to_remove.append(current_items[item_type].id)
        
        # Items to add (only in to_purpose)
        for item_type in to_requirements.get("required", []):
            if item_type not in from_requirements.get("required", []):
                items_to_add.append({
                    "type": item_type,
                    "count": to_requirements.get("counts", {}).get(item_type, 1)
                })
        
        # Generate phased steps
        phased_steps = self._generate_phased_steps(
            items_to_remove, items_to_add, items_to_relocate
        )
        
        return TransitionPlan(
            from_purpose=from_purpose,
            to_purpose=to_purpose,
            items_to_keep=items_to_keep,
            items_to_remove=items_to_remove,
            items_to_add=items_to_add,
            items_to_relocate=items_to_relocate,
            phased_steps=phased_steps
        )
    
    def _generate_phased_steps(
        self,
        items_to_remove: List[str],
        items_to_add: List[Dict[str, Any]],
        items_to_relocate: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Generate phased transition steps"""
        steps = []
        
        # Phase 1: Remove items not needed
        if items_to_remove:
            steps.append({
                "phase": 1,
                "description": "Remove items not needed for new purpose",
                "actions": [{"action": "remove", "item_id": item_id} for item_id in items_to_remove]
            })
        
        # Phase 2: Relocate existing items
        if items_to_relocate:
            steps.append({
                "phase": 2,
                "description": "Relocate items to new positions",
                "actions": items_to_relocate
            })
        
        # Phase 3: Add new items
        if items_to_add:
            steps.append({
                "phase": 3,
                "description": "Add items for new purpose",
                "actions": [{"action": "add", **item} for item in items_to_add]
            })
        
        return steps





