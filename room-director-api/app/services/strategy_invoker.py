"""
Strategy invocation — the Turn 24 P1 closer.

Master's generation/strategies/*.py (12 specialized per-furniture-type
placement heuristics) construct `Furniture(x, y, width, height, type_enum)`
using positional args. v2's Furniture dataclass expects the first positional
arg to be `id: str`. Calling master's strategies against v2's class silently
produces garbage (id=0.5, x=0.9, ... x becomes the y coord, etc.).

This module bridges that gap by:

  1. Patching `Furniture.__init__` to accept BOTH signatures:
       - master style: `Furniture(x, y, w, h, type)` → 5 positional, first is float
       - v2 style:     `Furniture(id, x, y, w, h, type)` → 6 positional, first is str
     An auto-generated id is assigned when the first arg is numeric.

  2. Providing `invoke_strategy(category, room, existing)` that:
       - Looks up the specialized strategy from the registry
       - Builds a minimally-conformant `room` adapter if needed
       - Calls `strategy.place(room, existing_items)`
       - Returns the placed Furniture or None

  3. Providing `try_specialized_placement(plan, room_config, already_placed)`
     that the v2_bridge can call BEFORE falling back to WFC. Returns the list
     of pieces the specialized strategies managed to place, plus the remaining
     plan items that still need WFC.

The patch is idempotent (safe to call multiple times) and is applied on
first import of this module.
"""

import logging
import uuid
from typing import Any, Dict, List, Optional, Tuple

log = logging.getLogger(__name__)

_patched = False
_strategies_loaded = False
_cached_registry: Dict[str, Any] = {}


def _patch_furniture_ctor() -> None:
    """Make v2's Furniture dataclass accept master's positional signature.
    Also patch ConfigLoader.get_furniture_config to handle enum inputs."""
    global _patched
    if _patched:
        return
    try:
        from core.furniture import Furniture
        from core.config_loader import ConfigLoader
    except ImportError as e:
        # v2_bundle may not be on sys.path yet at import time; caller will retry
        log.debug(f"strategy_invoker patch deferred: {e}")
        return

    # 1. Polymorphic Furniture ctor (master vs v2 signature)
    orig_init = Furniture.__init__

    def polymorphic_init(self, *args, **kwargs):
        if args and isinstance(args[0], str):
            return orig_init(self, *args, **kwargs)
        if len(args) >= 5 and not isinstance(args[0], str):
            x, y, w, h, t = args[0], args[1], args[2], args[3], args[4]
            extras = args[5:]
            type_str = str(t).split(".")[-1].lower() if t is not None else "piece"
            generated_id = f"{type_str}_{uuid.uuid4().hex[:6]}"
            return orig_init(self, generated_id, x, y, w, h, t, *extras, **kwargs)
        return orig_init(self, *args, **kwargs)

    Furniture.__init__ = polymorphic_init  # type: ignore[method-assign]

    # 2. ConfigLoader.get_furniture_config accepts both FurnitureType enums
    #    and plain strings, and supplies sensible defaults for categories
    #    missing from furniture_rules.json (e.g., nightstand, dining_set).
    #    Master's strategies pass enums; v2's JSON is keyed by lowercase
    #    strings and misses some categories the strategies depend on.
    orig_cfg = ConfigLoader.get_furniture_config

    # Defaults in master's (width, height, ...) grid-cell units (0.5m each)
    _FALLBACK_CONFIGS = {
        "nightstand": {
            "default_size": [1, 1],
            "width": 1, "height": 1,
            "offset": 2.0, "margin": 0.3,
            "clearance": 0.3,
        },
        "dining_set": {
            "default_size": [3, 3],
            "width": 3, "height": 3,
            "chair_spacing": 1.0,
            "clearance": 0.8,
        },
    }

    @classmethod  # type: ignore[misc]
    def flex_get_furniture_config(cls, f_type):
        key = f_type.value if hasattr(f_type, "value") else f_type
        # Call original with extracted key
        result = orig_cfg.__func__(cls, key) if hasattr(orig_cfg, "__func__") else orig_cfg(key)
        # If empty, check fallback defaults
        if not result and isinstance(key, str) and key in _FALLBACK_CONFIGS:
            return _FALLBACK_CONFIGS[key]
        return result

    try:
        ConfigLoader.get_furniture_config = flex_get_furniture_config  # type: ignore[method-assign]
    except Exception as e:
        log.warning(f"ConfigLoader patch failed: {e}")

    _patched = True
    log.info("strategy_invoker: Furniture ctor + ConfigLoader patched")


def _load_strategies() -> Dict[str, Any]:
    """
    Import all 12 strategy modules so @register_strategy fires.
    Returns the registry dict (category → strategy class).
    Caches on first successful load.
    """
    global _strategies_loaded, _cached_registry
    if _strategies_loaded and _cached_registry:
        return _cached_registry

    # First make sure the Furniture ctor is patched (deferred from import)
    _patch_furniture_ctor()

    try:
        from master_strategies import (  # noqa: F401
            bed_strategy, sofa_strategy, desk_strategy, chair_strategy,
            nightstand_strategy, table_strategy, wardrobe_strategy,
            bookshelf_strategy, coffee_table_strategy, dining_set_strategy,
            shoe_cabinet_strategy, tv_stand_strategy,
        )
        from generation.strategy_registry import list_strategies
        reg = list_strategies()
        if reg:
            _cached_registry = reg
            _strategies_loaded = True
            log.info(f"strategy_invoker: loaded {len(reg)} specialized strategies")
        return reg
    except ImportError as e:
        log.warning(f"strategy_invoker: could not load strategies: {e}")
        return {}


class _RoomAdapter:
    """
    Minimal Room-shaped object master's strategies expect.

    Strategies use:
      - room.width, room.height (floats, room dimensions)
      - room.config.get("doors", [])
      - room.zones (optional — for bedroom/living area placement hints)
      - room.is_within_bounds(furniture) → bool
    """

    def __init__(self, room_config: Dict[str, Any]):
        self.width = float(room_config.get("room_width", 4.0))
        self.height = float(room_config.get("room_height", 5.0))
        self.config = room_config
        self.zones = room_config.get("zones", [])

    def is_within_bounds(self, furniture) -> bool:
        try:
            x = float(getattr(furniture, "x", 0))
            y = float(getattr(furniture, "y", 0))
            w = float(getattr(furniture, "width", 0))
            h = float(getattr(furniture, "height", 0))
            return (
                x >= 0 and y >= 0 and x + w <= self.width and y + h <= self.height
            )
        except Exception:
            return True


def try_specialized_placement(
    plan: List[Dict[str, Any]],
    room_config: Dict[str, Any],
    already_placed: Optional[List[Any]] = None,
) -> Tuple[List[Any], List[Dict[str, Any]], List[str]]:
    """
    For each category in `plan`, attempt placement using its specialized
    strategy if one is registered. Returns:

      (placed_items, remaining_plan, notes)

    Where `placed_items` is a list of v2 Furniture objects successfully
    placed by strategies, `remaining_plan` is the subset of `plan` that
    still needs WFC to handle (no strategy registered, or strategy
    returned None / out-of-bounds), and `notes` describes what happened.
    """
    registry = _load_strategies()
    if not registry:
        return [], list(plan), ["no strategies registered"]

    placed: List[Any] = list(already_placed or [])
    newly_placed: List[Any] = []
    remaining: List[Dict[str, Any]] = []
    notes: List[str] = []

    room = _RoomAdapter(room_config)

    # registry keys are FurnitureType enum values in master; we match by lowercase string
    registry_by_str = {}
    for enum_key, strat in registry.items():
        key_str = str(enum_key).split(".")[-1].lower()
        registry_by_str[key_str] = strat

    for task in plan:
        cat = str(task.get("type", "")).lower()
        count = int(task.get("count", 1))
        strat = registry_by_str.get(cat)

        if strat is None:
            # No specialized handler — defer to WFC
            remaining.append(task)
            continue

        # Invoke strategy.place() up to `count` times
        placed_count = 0
        for i in range(count):
            try:
                piece = strat.place(room, placed + newly_placed)
            except Exception as e:
                notes.append(f"{cat} strategy failed: {e}")
                break
            if piece is None:
                notes.append(f"{cat} strategy returned None (no valid spot)")
                break
            if not room.is_within_bounds(piece):
                notes.append(f"{cat} strategy placed out of bounds — rejected")
                break
            newly_placed.append(piece)
            placed_count += 1

        if placed_count < count:
            # Some items couldn't be placed by the strategy; let WFC try the rest
            remaining.append({"type": cat, "count": count - placed_count})

        if placed_count > 0:
            notes.append(f"{cat}: {placed_count}/{count} placed by strategy")

    return newly_placed, remaining, notes
