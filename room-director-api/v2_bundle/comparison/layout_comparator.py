"""Layout Comparator - Compares multiple layout options"""
from typing import List, Dict, Any, Tuple, Optional
from core.furniture import Furniture
from evaluation.layout_evaluator import LayoutEvaluator
from interfaces.layout_exporter import LayoutExporter


class LayoutComparator:
    """Compares multiple layouts"""
    
    def __init__(self, room_config: Dict[str, Any]):
        """Initialize comparator"""
        self.room_config = room_config
        self.evaluator = LayoutEvaluator(room_config)
    
    def compare_layouts(
        self,
        layouts: List[List[Furniture]],
        layout_names: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """Compare multiple layouts"""
        if layout_names is None:
            layout_names = [f"Layout {i+1}" for i in range(len(layouts))]
        
        comparisons = []
        for i, (layout, name) in enumerate(zip(layouts, layout_names)):
            report = self.evaluator.evaluate(layout)
            comparisons.append({
                "name": name,
                "score": report.overall_score,
                "dimension_scores": {
                    dim: dim_score.score
                    for dim, dim_score in report.dimension_scores.items()
                },
                "issues": len(report.prioritized_issues)
            })
        
        # Find differences
        differences = self._find_differences(layouts)
        
        return {
            "comparisons": comparisons,
            "differences": differences,
            "best_score": max(c["score"] for c in comparisons),
            "best_layout": layout_names[comparisons.index(max(comparisons, key=lambda x: x["score"]))]
        }
    
    def _find_differences(self, layouts: List[List[Furniture]]) -> List[Dict[str, Any]]:
        """Find differences between layouts"""
        if len(layouts) < 2:
            return []
        
        differences = []
        base_layout = layouts[0]
        
        for i, layout in enumerate(layouts[1:], 1):
            diff = LayoutExporter.generate_diff(base_layout, layout)
            differences.append({
                "layout_index": i,
                "moved": diff["moved"],
                "added": diff["added"],
                "removed": diff["removed"]
            })
        
        return differences





