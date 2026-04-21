"""Branch Manager - Manages layout branches for parallel exploration"""
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, field
from datetime import datetime
from versioning.layout_version_manager import LayoutVersion, LayoutVersionManager
from versioning.version_comparator import VersionComparator
from core.furniture import Furniture
import copy


@dataclass
class Branch:
    """A layout branch"""
    branch_id: str
    name: str
    base_version_id: int
    versions: List[LayoutVersion]
    current_version_index: int = 0


class BranchManager:
    """Manages layout branches"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize branch manager"""
        self.room_config = room_config
        self.branches: List[Branch] = []
        self.version_manager = LayoutVersionManager()
        self.comparator = VersionComparator(room_config)
    
    def create_branch(
        self,
        base_version: LayoutVersion,
        name: str
    ) -> Branch:
        """Create a new branch from a version"""
        import uuid
        branch_id = str(uuid.uuid4())[:8]
        
        branch = Branch(
            branch_id=branch_id,
            name=name,
            base_version_id=base_version.version_id,
            versions=[copy.deepcopy(base_version)],
            current_version_index=0
        )
        
        self.branches.append(branch)
        return branch
    
    def add_version_to_branch(
        self,
        branch_id: str,
        layout: List[Furniture],
        trigger: str
    ) -> Optional[LayoutVersion]:
        """Add version to a branch"""
        branch = next((b for b in self.branches if b.branch_id == branch_id), None)
        if not branch:
            return None
        
        version = LayoutVersion(
            version_id=len(branch.versions),
            timestamp=datetime.now(),
            layout=copy.deepcopy(layout),
            constraints_at_time=[],
            trigger=trigger
        )
        
        branch.versions.append(version)
        branch.current_version_index = len(branch.versions) - 1
        
        return version
    
    def compare_branches(
        self,
        branch1_id: str,
        branch2_id: str
    ) -> Dict[str, Any]:
        """Compare two branches"""
        branch1 = next((b for b in self.branches if b.branch_id == branch1_id), None)
        branch2 = next((b for b in self.branches if b.branch_id == branch2_id), None)
        
        if not branch1 or not branch2:
            return {"error": "Branch not found"}
        
        version1 = branch1.versions[branch1.current_version_index]
        version2 = branch2.versions[branch2.current_version_index]
        
        return self.comparator.compare_versions(version1, version2)
    
    def merge_branches(
        self,
        branch1_id: str,
        branch2_id: str
    ) -> Optional[List[Furniture]]:
        """Merge compatible branches"""
        # Simplified merge - would need more sophisticated logic
        branch1 = next((b for b in self.branches if b.branch_id == branch1_id), None)
        branch2 = next((b for b in self.branches if b.branch_id == branch2_id), None)
        
        if not branch1 or not branch2:
            return None
        
        # For now, return branch1's layout
        # Full implementation would intelligently combine elements
        return copy.deepcopy(branch1.versions[branch1.current_version_index].layout)





