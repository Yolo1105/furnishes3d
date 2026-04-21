"""Multi-Purpose Support - Supports mixed-purpose rooms"""
from typing import Dict, List, Any, Optional
from core.furniture import Furniture
from transitions.purpose_templates import PurposeTemplates


class MultiPurposeSupport:
    """Supports mixed-purpose rooms"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize multi-purpose support"""
        self.room_config = room_config
        self.templates = PurposeTemplates()
    
    def allocate_zones(
        self,
        purposes: List[str],
        room_width: float,
        room_height: float
    ) -> Dict[str, Dict[str, float]]:
        """Allocate zones for different purposes"""
        zones = {}
        
        if len(purposes) == 1:
            # Single purpose - use entire room
            zones[purposes[0]] = {
                "x": 0, "y": 0,
                "width": room_width, "height": room_height
            }
        elif len(purposes) == 2:
            # Split room
            zones[purposes[0]] = {
                "x": 0, "y": 0,
                "width": room_width / 2, "height": room_height
            }
            zones[purposes[1]] = {
                "x": room_width / 2, "y": 0,
                "width": room_width / 2, "height": room_height
            }
        else:
            # Multiple purposes - grid layout
            import math
            cols = math.ceil(math.sqrt(len(purposes)))
            rows = math.ceil(len(purposes) / cols)
            
            zone_w = room_width / cols
            zone_h = room_height / rows
            
            for i, purpose in enumerate(purposes):
                col = i % cols
                row = i // cols
                zones[purpose] = {
                    "x": col * zone_w,
                    "y": row * zone_h,
                    "width": zone_w,
                    "height": zone_h
                }
        
        return zones





