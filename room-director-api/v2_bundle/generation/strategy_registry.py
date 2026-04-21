"""
Shim for generation.strategy_registry.

Master's `strategies/*.py` all import `register_strategy` from this module
as a decorator, but the module was never authored. This shim provides a
no-op decorator + a lookup dict so the strategy files can be imported
and their place() functions called directly.

Usage from the strategies side:
    from generation.strategy_registry import register_strategy

    @register_strategy("bed")
    def place(layout, room):
        ...

Usage from the caller side:
    from generation.strategy_registry import get_strategy
    strat = get_strategy("bed")
    if strat:
        layout = strat(layout, room)
"""

from typing import Any, Callable, Dict, Optional

_REGISTRY: Dict[str, Callable[..., Any]] = {}


def register_strategy(furniture_type: str) -> Callable[[Callable[..., Any]], Callable[..., Any]]:
    """Decorator. Registers the wrapped function under `furniture_type`."""

    def decorator(fn: Callable[..., Any]) -> Callable[..., Any]:
        _REGISTRY[furniture_type] = fn
        return fn

    return decorator


def get_strategy(furniture_type: str) -> Optional[Callable[..., Any]]:
    """Fetch a previously-registered strategy, or None."""
    return _REGISTRY.get(furniture_type)


def list_strategies() -> Dict[str, Callable[..., Any]]:
    """All registered strategies."""
    return dict(_REGISTRY)
