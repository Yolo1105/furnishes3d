"""
Layout Exporter - Exports layouts with status annotations and generates diffs.

Phase 1: Enables exporting layouts with status and comparing layouts.
"""

import json
import yaml
from typing import List, Dict, Any, Optional
from pathlib import Path
from core.furniture import Furniture
from datetime import datetime


class LayoutExporter:
    """Exports layouts with status annotations and generates diff reports"""
    
    @staticmethod
    def export_to_json(
        furniture_list: List[Furniture],
        file_path: str,
        include_metadata: bool = True
    ):
        """
        Export layout to JSON file.
        
        Args:
            furniture_list: List of Furniture objects
            file_path: Output file path
            include_metadata: Include export timestamp and metadata
        """
        data = {
            "furniture": [f.to_dict() for f in furniture_list]
        }
        
        if include_metadata:
            data["metadata"] = {
                "exported_at": datetime.now().isoformat(),
                "furniture_count": len(furniture_list),
                "version": "1.0"
            }
        
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2)
    
    @staticmethod
    def export_to_yaml(
        furniture_list: List[Furniture],
        file_path: str,
        include_metadata: bool = True
    ):
        """Export layout to YAML file"""
        data = {
            "furniture": [f.to_dict() for f in furniture_list]
        }
        
        if include_metadata:
            data["metadata"] = {
                "exported_at": datetime.now().isoformat(),
                "furniture_count": len(furniture_list),
                "version": "1.0"
            }
        
        with open(file_path, 'w', encoding='utf-8') as f:
            yaml.dump(data, f, default_flow_style=False, sort_keys=False)
    
    @staticmethod
    def export_partial(
        furniture_list: List[Furniture],
        file_path: str,
        only_changed: bool = True,
        changed_ids: Optional[List[str]] = None
    ):
        """
        Export only changed items.
        
        Args:
            furniture_list: List of Furniture objects
            file_path: Output file path
            only_changed: If True, only export items with status != EXISTING
            changed_ids: Specific IDs to export (overrides only_changed)
        """
        if changed_ids:
            items_to_export = [f for f in furniture_list if f.id in changed_ids]
        elif only_changed:
            items_to_export = [f for f in furniture_list if f.status.value != "existing"]
        else:
            items_to_export = furniture_list
        
        LayoutExporter.export_to_json(items_to_export, file_path)
    
    @staticmethod
    def generate_diff(
        old_layout: List[Furniture],
        new_layout: List[Furniture]
    ) -> Dict[str, Any]:
        """
        Generate diff report between two layouts.
        
        Returns:
            {
                "unchanged": List[Dict],  # Items in same position
                "moved": List[Dict],  # Items that moved
                "added": List[Dict],  # New items
                "removed": List[Dict],  # Removed items
                "rotated": List[Dict],  # Items that only rotated
                "status_changed": List[Dict]  # Items with status changes
            }
        """
        old_by_id = {f.id: f for f in old_layout}
        new_by_id = {f.id: f for f in new_layout}
        
        unchanged = []
        moved = []
        added = []
        removed = []
        rotated = []
        status_changed = []
        
        # Find unchanged, moved, rotated, status_changed
        for new_f in new_layout:
            if new_f.id in old_by_id:
                old_f = old_by_id[new_f.id]
                
                # Check if unchanged
                if (abs(new_f.x - old_f.x) < 0.01 and
                    abs(new_f.y - old_f.y) < 0.01 and
                    abs(new_f.rotation - old_f.rotation) < 0.1 and
                    new_f.status == old_f.status):
                    unchanged.append({
                        "id": new_f.id,
                        "type": new_f.type,
                        "position": (new_f.x, new_f.y),
                        "rotation": new_f.rotation
                    })
                else:
                    # Check what changed
                    position_changed = (abs(new_f.x - old_f.x) >= 0.01 or
                                      abs(new_f.y - old_f.y) >= 0.01)
                    rotation_changed = abs(new_f.rotation - old_f.rotation) >= 0.1
                    status_changed_flag = new_f.status != old_f.status
                    
                    if position_changed and not rotation_changed:
                        moved.append({
                            "id": new_f.id,
                            "type": new_f.type,
                            "old_position": (old_f.x, old_f.y),
                            "new_position": (new_f.x, new_f.y),
                            "distance": ((new_f.x - old_f.x)**2 + (new_f.y - old_f.y)**2)**0.5
                        })
                    elif rotation_changed and not position_changed:
                        rotated.append({
                            "id": new_f.id,
                            "type": new_f.type,
                            "old_rotation": old_f.rotation,
                            "new_rotation": new_f.rotation
                        })
                    else:
                        moved.append({
                            "id": new_f.id,
                            "type": new_f.type,
                            "old_position": (old_f.x, old_f.y),
                            "new_position": (new_f.x, new_f.y),
                            "old_rotation": old_f.rotation,
                            "new_rotation": new_f.rotation,
                            "distance": ((new_f.x - old_f.x)**2 + (new_f.y - old_f.y)**2)**0.5
                        })
                    
                    if status_changed_flag:
                        status_changed.append({
                            "id": new_f.id,
                            "type": new_f.type,
                            "old_status": old_f.status.value,
                            "new_status": new_f.status.value
                        })
            else:
                # New item
                added.append({
                    "id": new_f.id,
                    "type": new_f.type,
                    "position": (new_f.x, new_f.y),
                    "rotation": new_f.rotation,
                    "status": new_f.status.value
                })
        
        # Find removed items
        for old_f in old_layout:
            if old_f.id not in new_by_id:
                removed.append({
                    "id": old_f.id,
                    "type": old_f.type,
                    "old_position": (old_f.x, old_f.y),
                    "old_rotation": old_f.rotation
                })
        
        return {
            "unchanged": unchanged,
            "moved": moved,
            "added": added,
            "removed": removed,
            "rotated": rotated,
            "status_changed": status_changed,
            "summary": {
                "unchanged_count": len(unchanged),
                "moved_count": len(moved),
                "added_count": len(added),
                "removed_count": len(removed),
                "rotated_count": len(rotated),
                "status_changed_count": len(status_changed)
            }
        }
    
    @staticmethod
    def export_diff_report(
        old_layout: List[Furniture],
        new_layout: List[Furniture],
        file_path: str
    ):
        """Export diff report to JSON file"""
        diff = LayoutExporter.generate_diff(old_layout, new_layout)
        
        with open(file_path, 'w', encoding='utf-8') as f:
            json.dump(diff, f, indent=2)


def example_usage():
    """Example of exporting and diffing layouts"""
    from core.furniture import Furniture, FurnitureStatus, Movability, MoveDifficulty
    
    # Create old layout
    old_layout = [
        Furniture(
            id="bed_1", type="bed", x=3.0, y=2.0, width=2.0, height=1.5, rotation=0,
            status=FurnitureStatus.EXISTING
        ),
        Furniture(
            id="desk_1", type="desk", x=1.0, y=1.0, width=1.2, height=0.6, rotation=0,
            status=FurnitureStatus.EXISTING
        )
    ]
    
    # Create new layout (desk moved)
    new_layout = [
        Furniture(
            id="bed_1", type="bed", x=3.0, y=2.0, width=2.0, height=1.5, rotation=0,
            status=FurnitureStatus.EXISTING
        ),
        Furniture(
            id="desk_1", type="desk", x=5.0, y=1.0, width=1.2, height=0.6, rotation=90,
            status=FurnitureStatus.EXISTING
        ),
        Furniture(
            id="chair_1", type="chair", x=5.8, y=1.0, width=0.5, height=0.5, rotation=0,
            status=FurnitureStatus.NEW
        )
    ]
    
    # Generate diff
    diff = LayoutExporter.generate_diff(old_layout, new_layout)
    
    print("Diff Report:")
    print(f"  Unchanged: {diff['summary']['unchanged_count']}")
    print(f"  Moved: {diff['summary']['moved_count']}")
    print(f"  Added: {diff['summary']['added_count']}")
    print(f"  Removed: {diff['summary']['removed_count']}")
    
    if diff['moved']:
        print("\nMoved items:")
        for item in diff['moved']:
            print(f"  {item['id']}: {item['old_position']} → {item['new_position']}")


if __name__ == "__main__":
    example_usage()





