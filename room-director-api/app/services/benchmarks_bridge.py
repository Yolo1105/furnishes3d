"""
Benchmarks bridge — regression tests against v2's canonical layout specs.

Loads the 5 reference YAMLs from v2_bundle/benchmarks/ and exposes them
as test fixtures. Each benchmark has:
  - room_config (dimensions, doors, windows, scoring weights)
  - furniture_plan (list of required pieces with size + placement constraints)

Use cases:
  - Regression testing: "did my code change break the medium_bedroom layout?"
  - Demos: "show me what the system does with a narrow corridor"
  - User benchmarking: "how does my layout score vs the canonical ones?"
"""

import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)

_available: Optional[bool] = None
_cache: Optional[Dict[str, Dict[str, Any]]] = None


def _probe() -> bool:
    global _available
    if _available is not None:
        return _available
    try:
        import yaml  # noqa
        _available = True
    except ImportError:
        _available = False
        log.warning("benchmarks unavailable: PyYAML not installed")
    return _available


def _bundle_root() -> Path:
    """Locate v2_bundle/benchmarks/ relative to this file."""
    return Path(__file__).resolve().parent.parent.parent / "v2_bundle" / "benchmarks"


def _load_all() -> Dict[str, Dict[str, Any]]:
    """Load and cache all benchmark YAMLs. Called on first access."""
    global _cache
    if _cache is not None:
        return _cache
    if not _probe():
        _cache = {}
        return _cache

    import yaml
    root = _bundle_root()
    if not root.exists():
        log.warning(f"benchmarks dir not found at {root}")
        _cache = {}
        return _cache

    out: Dict[str, Dict[str, Any]] = {}
    for path in sorted(root.glob("*.yaml")):
        try:
            with path.open() as fp:
                data = yaml.safe_load(fp) or {}
            out[path.stem] = data
        except Exception as e:
            log.warning(f"benchmarks: failed to load {path.name}: {e}")
    _cache = out
    log.info(f"benchmarks loaded {len(out)} reference layouts: {list(out.keys())}")
    return out


class BenchmarksBridge:
    """Exposes benchmark YAMLs as structured fixtures."""

    def __init__(self):
        self.available = _probe()

    def list_benchmarks(self) -> Dict[str, Any]:
        """Return the name + summary of each loaded benchmark."""
        if not self.available:
            return {"available": False, "benchmarks": []}
        loaded = _load_all()
        summary = []
        for name, data in loaded.items():
            room = data.get("room_config", {})
            plan = data.get("furniture_plan", {})
            furniture = plan.get("furniture_list", [])
            summary.append({
                "name": name,
                "room_width_m": float(room.get("room_width", 0)),
                "room_depth_m": float(room.get("room_height", 0)),
                "piece_count": len(furniture),
                "has_doors": bool(room.get("doors")),
                "has_windows": bool(room.get("windows")),
            })
        return {"available": True, "benchmarks": summary}

    def get_benchmark(self, name: str) -> Dict[str, Any]:
        """Return one benchmark's full spec."""
        if not self.available:
            return {"available": False, "benchmark": None}
        loaded = _load_all()
        if name not in loaded:
            return {"available": True, "found": False, "benchmark": None}
        return {"available": True, "found": True, "benchmark": loaded[name]}

    def to_scene_graph(self, name: str) -> Dict[str, Any]:
        """
        Convert a benchmark YAML into our SceneGraph shape.
        This lets the frontend /design/layout endpoint accept it directly.
        """
        if not self.available:
            return {"available": False}
        loaded = _load_all()
        if name not in loaded:
            return {"available": True, "found": False}

        data = loaded[name]
        room = data.get("room_config", {})
        plan = data.get("furniture_plan", {})
        furniture = plan.get("furniture_list", [])

        # Synthesize doors/windows in our opening-on-wall format
        openings = []
        for d in room.get("doors", []):
            if isinstance(d, list) and len(d) >= 4:
                # Benchmark uses [x, y, w, h] rectangles; approximate as
                # south-wall door if y near 0, else west wall if x near 0
                x, y, w, _h = d[0], d[1], d[2], d[3]
                if y < 0.5:
                    openings.append({"kind": "door", "wall": "south", "x_offset": float(x), "width": float(w)})
                elif x < 0.5:
                    openings.append({"kind": "door", "wall": "west", "x_offset": float(y), "width": float(w)})
        for win in room.get("windows", []):
            if isinstance(win, list) and len(win) >= 4:
                x, y, w, _h = win[0], win[1], win[2], win[3]
                if y > float(room.get("room_height", 0)) - 1:
                    openings.append({"kind": "window", "wall": "north", "x_offset": float(x), "width": float(w)})

        pieces = []
        for f in furniture:
            spec = f.get("spec", {})
            pieces.append({
                "id": f.get("instance_id", f"piece_{len(pieces)}"),
                "category": f.get("type", "unknown"),
                "description": f.get("description", f.get("type", "")),
                "user_requested": True,
                "dimensions_hint": {
                    "length": float(spec.get("width", 1.0)),
                    "width": float(spec.get("height", 1.0)),
                    "height": float(spec.get("depth", 0.8)),
                },
            })

        scene_graph = {
            "style": {
                "name": "neutral",
                "palette": {"walls": "#f0ede5", "accent": "#d46438", "floor_tint": "#a08060"},
                "materials": {},
                "lighting": "neutral",
                "mood": "neutral",
                "forbidden": [],
            },
            "room": {
                "width_m": float(room.get("room_width", 4.0)),
                "depth_m": float(room.get("room_height", 5.0)),
                "height_m": 2.7,
                "shape": room.get("shape", "rectangle"),
                "openings": openings,
            },
            "pieces": pieces,
            "relations": [],
        }
        return {"available": True, "found": True, "scene_graph": scene_graph}
