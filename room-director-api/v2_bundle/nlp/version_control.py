"""
Version Control - Enhanced version management for layouts.

Phase 9: Provides version comparison, element-level restoration, and metadata tracking.
"""

from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from core.furniture import Furniture
from nlp.context_manager import LayoutVersion


@dataclass
class VersionMetadata:
    """Metadata for a layout version"""
    version_id: int
    timestamp: datetime
    trigger: str  # What action created this version
    user_feedback: Optional[str] = None
    score: Optional[float] = None
    constraints_at_time: List[Dict[str, Any]] = field(default_factory=list)
    notes: Optional[str] = None


@dataclass
class VersionDiff:
    """Represents differences between two versions"""
    added_furniture: List[Furniture] = field(default_factory=list)
    removed_furniture: List[Furniture] = field(default_factory=list)
    moved_furniture: List[Tuple[Furniture, Furniture]] = field(default_factory=list)  # (old, new)
    unchanged_furniture: List[Furniture] = field(default_factory=list)


class VersionController:
    """Enhanced version control for layouts"""
    
    def __init__(self, max_history: int = 10):
        """Initialize version controller"""
        self.versions: List[LayoutVersion] = []
        self.metadata: Dict[int, VersionMetadata] = {}
        self.max_history = max_history
        self.current_version_id: Optional[int] = None
    
    def save_version(
        self,
        layout: List[Furniture],
        furniture_plan: Dict[str, Any],
        trigger: str = "generation",
        user_feedback: Optional[str] = None,
        score: Optional[float] = None,
        constraints: Optional[List[Dict[str, Any]]] = None,
        notes: Optional[str] = None
    ) -> int:
        """
        Save a new version with metadata.
        
        Args:
            layout: Current layout
            furniture_plan: Furniture plan used
            trigger: What action created this version
            user_feedback: User feedback if any
            score: Layout score if available
            constraints: Constraints applied at this time
            notes: Additional notes
            
        Returns:
            Version ID
        """
        version_id = len(self.versions) + 1
        
        version = LayoutVersion(
            version_id=version_id,
            timestamp=datetime.now(),
            layout=layout.copy(),
            furniture_plan=furniture_plan.copy(),
            score=score,
            user_feedback=user_feedback
        )
        
        metadata = VersionMetadata(
            version_id=version_id,
            timestamp=datetime.now(),
            trigger=trigger,
            user_feedback=user_feedback,
            score=score,
            constraints_at_time=constraints or [],
            notes=notes
        )
        
        self.versions.append(version)
        self.metadata[version_id] = metadata
        self.current_version_id = version_id
        
        # Limit history
        if len(self.versions) > self.max_history:
            removed = self.versions.pop(0)
            if removed.version_id in self.metadata:
                del self.metadata[removed.version_id]
        
        return version_id
    
    def get_version(self, version_id: int) -> Optional[LayoutVersion]:
        """Get a specific version by ID"""
        for version in self.versions:
            if version.version_id == version_id:
                return version
        return None
    
    def get_current_version(self) -> Optional[LayoutVersion]:
        """Get the current version"""
        if self.current_version_id:
            return self.get_version(self.current_version_id)
        return self.versions[-1] if self.versions else None
    
    def undo(self) -> Optional[LayoutVersion]:
        """Restore previous version"""
        if len(self.versions) < 2:
            return None
        
        # Remove current version
        current = self.versions.pop()
        if current.version_id in self.metadata:
            del self.metadata[current.version_id]
        
        # Set previous as current
        previous = self.versions[-1]
        self.current_version_id = previous.version_id
        
        return previous
    
    def redo(self) -> Optional[LayoutVersion]:
        """Redo (restore next version) - Note: Limited by history"""
        # Redo is limited since we don't keep a forward history
        # This would require a more complex implementation
        return None
    
    def compare_versions(
        self,
        version_id1: int,
        version_id2: int
    ) -> VersionDiff:
        """
        Compare two versions and return differences.
        
        Args:
            version_id1: First version ID
            version_id2: Second version ID
            
        Returns:
            VersionDiff with changes
        """
        v1 = self.get_version(version_id1)
        v2 = self.get_version(version_id2)
        
        if not v1 or not v2:
            return VersionDiff()
        
        diff = VersionDiff()
        
        # Create maps of furniture by ID
        v1_furniture = {f.id: f for f in v1.layout}
        v2_furniture = {f.id: f for f in v2.layout}
        
        # Find added furniture
        for f_id, furniture in v2_furniture.items():
            if f_id not in v1_furniture:
                diff.added_furniture.append(furniture)
        
        # Find removed furniture
        for f_id, furniture in v1_furniture.items():
            if f_id not in v2_furniture:
                diff.removed_furniture.append(furniture)
        
        # Find moved/changed furniture
        for f_id, f2 in v2_furniture.items():
            if f_id in v1_furniture:
                f1 = v1_furniture[f_id]
                # Check if position changed
                if (abs(f1.x - f2.x) > 0.1 or 
                    abs(f1.y - f2.y) > 0.1 or 
                    abs(f1.rotation - f2.rotation) > 1.0):
                    diff.moved_furniture.append((f1, f2))
                else:
                    diff.unchanged_furniture.append(f2)
        
        return diff
    
    def restore_element(
        self,
        source_version_id: int,
        furniture_id: str,
        target_version_id: Optional[int] = None
    ) -> Optional[Furniture]:
        """
        Restore a specific furniture element from a previous version.
        
        Args:
            source_version_id: Version to restore from
            furniture_id: ID of furniture to restore
            target_version_id: Version to restore to (default: current)
            
        Returns:
            Restored furniture or None if not found
        """
        source_version = self.get_version(source_version_id)
        if not source_version:
            return None
        
        # Find furniture in source version
        furniture = None
        for f in source_version.layout:
            if f.id == furniture_id:
                furniture = f
                break
        
        if not furniture:
            return None
        
        # If target specified, would need to update that version
        # For now, just return the furniture to be added to current
        return furniture
    
    def get_version_history(self) -> List[Dict[str, Any]]:
        """Get summary of version history"""
        history = []
        for version in self.versions:
            metadata = self.metadata.get(version.version_id)
            history.append({
                'version_id': version.version_id,
                'timestamp': version.timestamp.isoformat(),
                'trigger': metadata.trigger if metadata else 'unknown',
                'furniture_count': len(version.layout),
                'score': version.score,
                'user_feedback': version.user_feedback
            })
        return history


def example_usage():
    """Example of version control usage"""
    from core.furniture import Furniture
    
    controller = VersionController()
    
    # Save initial version
    layout1 = [
        Furniture(id="desk_1", x=2.0, y=1.5, width=1.2, height=0.6, type="desk", rotation=0)
    ]
    v1_id = controller.save_version(
        layout1,
        {'furniture_list': []},
        trigger="initial_generation"
    )
    
    # Save modified version
    layout2 = [
        Furniture(id="desk_1", x=3.0, y=1.5, width=1.2, height=0.6, type="desk", rotation=0),
        Furniture(id="chair_1", x=2.5, y=0.5, width=0.5, height=0.5, type="chair", rotation=0)
    ]
    v2_id = controller.save_version(
        layout2,
        {'furniture_list': []},
        trigger="user_refinement"
    )
    
    # Compare versions
    diff = controller.compare_versions(v1_id, v2_id)
    print(f"Added: {len(diff.added_furniture)}")
    print(f"Moved: {len(diff.moved_furniture)}")
    
    # Undo
    previous = controller.undo()
    print(f"Undone to version {previous.version_id if previous else None}")


if __name__ == "__main__":
    example_usage()





