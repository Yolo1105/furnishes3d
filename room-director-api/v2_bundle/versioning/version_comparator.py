"""Version Comparator - Compares layout versions"""
from typing import Dict, Any, Optional
from versioning.layout_version_manager import LayoutVersion
from interfaces.layout_exporter import LayoutExporter
from evaluation.layout_evaluator import LayoutEvaluator


class VersionComparator:
    """Compares layout versions"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize version comparator"""
        self.room_config = room_config
        self.evaluator = LayoutEvaluator(room_config)
    
    def compare_versions(
        self,
        version1: LayoutVersion,
        version2: LayoutVersion
    ) -> Dict[str, Any]:
        """Compare two versions"""
        # Generate diff
        diff = LayoutExporter.generate_diff(version1.layout, version2.layout)
        
        # Evaluate both versions
        report1 = self.evaluator.evaluate(version1.layout)
        report2 = self.evaluator.evaluate(version2.layout)
        
        return {
            "version1": {
                "id": version1.version_id,
                "timestamp": version1.timestamp.isoformat(),
                "score": report1.overall_score
            },
            "version2": {
                "id": version2.version_id,
                "timestamp": version2.timestamp.isoformat(),
                "score": report2.overall_score
            },
            "score_difference": report2.overall_score - report1.overall_score,
            "diff": diff,
            "what_changed": {
                "moved": len(diff["moved"]),
                "added": len(diff["added"]),
                "removed": len(diff["removed"]),
                "rotated": len(diff["rotated"])
            }
        }





