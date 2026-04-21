"""Purpose Templates - Defines requirements per room purpose"""
from typing import Dict, Any, List, Optional
import yaml
from pathlib import Path


class PurposeTemplates:
    """Manages room purpose templates"""
    
    def __init__(self, config_path: Optional[str] = None):
        """Initialize purpose templates"""
        if config_path is None:
            config_path = Path(__file__).parent.parent / "configs" / "purpose_templates.yaml"
        
        if Path(config_path).exists():
            with open(config_path, 'r', encoding='utf-8') as f:
                self.templates = yaml.safe_load(f)
        else:
            # Default templates
            self.templates = {
                "bedroom": {
                    "required": ["bed", "nightstand"],
                    "optional": ["wardrobe", "dresser"],
                    "counts": {"nightstand": 2}
                },
                "office": {
                    "required": ["desk", "chair"],
                    "optional": ["bookshelf"],
                    "counts": {}
                },
                "nursery": {
                    "required": ["crib", "changing_table"],
                    "optional": ["rocking_chair"],
                    "counts": {}
                }
            }
    
    def get_requirements(self, purpose: str) -> Dict[str, Any]:
        """Get requirements for a purpose"""
        return self.templates.get(purpose, {
            "required": [],
            "optional": [],
            "counts": {}
        })





