import json
import yaml
from pathlib import Path
from typing import Dict, Any
from core.furniture import FurnitureSpec

class ConfigLoader:
    CONFIG_DIR = Path(__file__).parent.parent / "configs"
    _furniture_config = None
    _room_config = None

    @staticmethod
    def _load_json(filename: str) -> Dict[str, Any]:
        with open(ConfigLoader.CONFIG_DIR / filename, "r") as f:
            return json.load(f)

    @staticmethod
    def _load_yaml(filename: str) -> Dict[str, Any]:
        with open(ConfigLoader.CONFIG_DIR / filename, "r") as f:
            return yaml.safe_load(f)

    @classmethod
    def get_furniture_config(cls, f_type: str) -> Dict[str, Any]:
        if cls._furniture_config is None:
            cls._furniture_config = cls._load_json("furniture_rules.json")
        return cls._furniture_config.get(f_type, {})

    @classmethod
    def get_furniture_spec(cls, f_type: str) -> FurnitureSpec:
        data = cls.get_furniture_config(f_type)
        if not data:
            print(f"⚠️  Unknown furniture type: '{f_type}' in furniture_rules.json")
            return FurnitureSpec(name=f_type, width=1, height=1)
        return FurnitureSpec(
            name=f_type,
            width=data.get("width", 1),
            height=data.get("height", 1),
            must_touch_wall=data.get("must_touch_wall", False),
            avoid_door_zone=data.get("avoid_door_zone", True),
        )

    @staticmethod
    def load_furniture_plan(path="configs/furniture_plan.yaml"):
        with open(path, "r", encoding="utf-8") as f:
            return yaml.safe_load(f)

    @classmethod
    def get_room_config(cls, path: str = None) -> Dict[str, Any]:
        if path is not None:
            with open(path, "r", encoding="utf-8") as f:
                raw = json.load(f)
        elif cls._room_config is None:
            raw = cls._load_json("room_config.json")
        else:
            return cls._room_config

        parsed = {
            **raw,
            "doors": cls._validate_rect_list(raw.get("doors", []), "door"),
            "windows": cls._validate_rect_list(raw.get("windows", []), "window"),
        }

        if path is None:
            cls._room_config = parsed

        return parsed

    @classmethod
    def is_fallback_enabled(cls) -> bool:
        """
        Check if fallback placement is enabled in the room config.
        Defaults to True if not specified.
        """
        room_config = cls.get_room_config()
        return room_config.get("enable_fallback", True)

    @staticmethod
    def _validate_rect_list(rects, label):
        def valid(entry):
            if len(entry) != 4:
                print(f"⚠️ Invalid {label} entry: {entry}")
                return None
            return tuple(map(float, entry))
        return [r for r in (valid(e) for e in rects) if r]

    @classmethod
    def get_scoring_weights(cls) -> Dict[str, float]:
        return cls.get_room_config().get("scoring_weights", {})

    @classmethod
    def get_reward_config(cls, path: str = None) -> Dict[str, float]:
        if path:
            with open(path, "r", encoding="utf-8") as f:
                return yaml.safe_load(f)
        return cls._load_yaml("reward_config.yaml")

    @classmethod
    def get_curriculum_config(cls) -> Dict[str, Any]:
        return cls._load_yaml("curriculum_schedule.yaml")
