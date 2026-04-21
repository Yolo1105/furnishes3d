"""Layout Version Manager - Manages layout versions and undo/redo"""
from typing import List, Dict, Any, Optional
from dataclasses import dataclass, field
from datetime import datetime
from core.furniture import Furniture
import copy
import json


@dataclass
class LayoutVersion:
    """A single layout version"""
    version_id: int
    timestamp: datetime
    layout: List[Furniture]
    constraints_at_time: List[Dict[str, Any]]
    trigger: str  # What action created this version
    user_feedback: Optional[str] = None
    name: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


class LayoutVersionManager:
    """Manages layout versions with undo/redo support"""
    
    def __init__(self, max_history: int = 50):
        """Initialize version manager"""
        self.versions: List[LayoutVersion] = []
        self.current_version_index: int = -1
        self.max_history = max_history
    
    def save_version(
        self,
        layout: List[Furniture],
        trigger: str,
        constraints: Optional[List[Dict[str, Any]]] = None,
        user_feedback: Optional[str] = None,
        name: Optional[str] = None
    ) -> LayoutVersion:
        """Save a new layout version"""
        # Remove any versions after current (if we're in the middle of history)
        if self.current_version_index < len(self.versions) - 1:
            self.versions = self.versions[:self.current_version_index + 1]
        
        version_id = len(self.versions)
        version = LayoutVersion(
            version_id=version_id,
            timestamp=datetime.now(),
            layout=copy.deepcopy(layout),
            constraints_at_time=constraints or [],
            trigger=trigger,
            user_feedback=user_feedback,
            name=name
        )
        
        self.versions.append(version)
        self.current_version_index = len(self.versions) - 1
        
        # Limit history size
        if len(self.versions) > self.max_history:
            self.versions = self.versions[-self.max_history:]
            self.current_version_index = len(self.versions) - 1
        
        return version
    
    def undo(self) -> Optional[LayoutVersion]:
        """Undo to previous version"""
        if self.current_version_index > 0:
            self.current_version_index -= 1
            return self.versions[self.current_version_index]
        return None
    
    def redo(self) -> Optional[LayoutVersion]:
        """Redo to next version"""
        if self.current_version_index < len(self.versions) - 1:
            self.current_version_index += 1
            return self.versions[self.current_version_index]
        return None
    
    def get_current_version(self) -> Optional[LayoutVersion]:
        """Get current version"""
        if 0 <= self.current_version_index < len(self.versions):
            return self.versions[self.current_version_index]
        return None
    
    def get_version(self, version_id: int) -> Optional[LayoutVersion]:
        """Get specific version by ID"""
        return next((v for v in self.versions if v.version_id == version_id), None)
    
    def can_undo(self) -> bool:
        """Check if undo is possible"""
        return self.current_version_index > 0
    
    def can_redo(self) -> bool:
        """Check if redo is possible"""
        return self.current_version_index < len(self.versions) - 1
    
    def get_version_history(self) -> List[Dict[str, Any]]:
        """Get version history summary"""
        return [
            {
                "version_id": v.version_id,
                "timestamp": v.timestamp.isoformat(),
                "trigger": v.trigger,
                "name": v.name,
                "is_current": i == self.current_version_index
            }
            for i, v in enumerate(self.versions)
        ]





