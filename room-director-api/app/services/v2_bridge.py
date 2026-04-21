"""
V2 Bridge — isolation layer between this service and Furniture-Arrangement v2.

v2 is a large, research-grade codebase. We do NOT want v2 internals leaking
into our API schemas. This bridge:

  1. Owns all v2 imports (lazy, protected by try/except)
  2. Translates our Pydantic models <-> v2's internal formats
  3. Provides a fallback mode when v2 isn't available (for local dev,
     CI, or graceful degradation if v2 has a startup failure)

If v2's internal API changes, only this file needs updating.
"""

import logging
import os
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)


class V2Bridge:
    """
    Translates between our Pydantic schemas and v2's Python objects.

    The bridge has two modes:
      - v2_available=True  : real v2 imports succeeded, use them
      - v2_available=False : v2 not importable, use fallback stubs

    Fallback mode is useful for:
      - Local dev without the full 26k-line dependency chain
      - CI tests that shouldn't pull in v2
      - Graceful degradation if v2 fails to import at startup
    """

    def __init__(self):
        self.v2_available = False
        self._try_load_v2()

    def _try_load_v2(self) -> None:
        """
        Probe v2 modules we actually call. v2 main_v2 is research-grade and
        has some broken internal imports (missing nlp.distance_interpreter,
        rules.evaluation, etc.). We only require the subset that WORKS:

          - nlp.intent_parser           ← core NLP
          - nlp.furniture_extractor     ← furniture identification
          - nlp.constraint_extractor    ← constraint extraction
          - nlp.ambiguity_detector      ← ambiguity flagging
          - nlp.aesthetic_translator    ← style → constraints
          - core.furniture              ← furniture typing
          - core.room                   ← room geometry
          - core.config_loader          ← YAML configs

        Layout is NOT routed through v2's SequentialWFCGenerator (that path
        is broken); layout uses our own WFC-ish placement in _fallback_layout
        which leverages v2's Room + Furniture dataclasses + archetype YAML.
        """
        try:
            from nlp.intent_parser import IntentParser  # noqa: F401
            from nlp.furniture_extractor import FurnitureExtractor  # noqa: F401
            from nlp.constraint_extractor import ConstraintExtractor  # noqa: F401
            from nlp.ambiguity_detector import AmbiguityDetector  # noqa: F401
            from nlp.aesthetic_translator import AestheticTranslator  # noqa: F401
            from core.furniture import FurnitureSpec  # noqa: F401
            from core.room import Room  # noqa: F401
            from core.config_loader import ConfigLoader  # noqa: F401

            self.v2_available = True
            log.info("v2 modules imported successfully (NLP + core)")
        except ImportError as e:
            log.warning(f"v2 modules unavailable: {e}")
            log.warning("Service running in FALLBACK mode — results will be stubs")
            self.v2_available = False

    # ==================================================================
    # Intent parsing (/design/intent)
    # ==================================================================

    def parse_intent(
        self, user_prompt: str, room_hint: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Run v2's NLP pipeline on the user prompt.

        Returns a dict shaped like:
          {
            "furniture": [{"type": "bed", "constraints": {...}}, ...],
            "lifestyle_hints": ["work_from_home"],
            "aesthetic_preferences": ["minimalist"],
            "room_size": {"width": 4, "depth": 5, "height": 2.7},
            "ambiguous": False,
            "clarification_needed": []
          }

        If v2 is unavailable, returns a plausible stub.
        """
        if not self.v2_available:
            return self._fallback_intent(user_prompt, room_hint)

        from nlp.intent_parser import IntentParser
        from nlp.constraint_extractor import ConstraintExtractor

        parser = IntentParser()
        extractor = ConstraintExtractor()

        intent = parser.parse(user_prompt)
        structured = extractor.extract_constraints(intent)

        return {
            "furniture": [
                {
                    "type": f["type"],
                    "constraints": structured.get(f["type"], {}),
                }
                for f in intent.furniture
            ],
            "lifestyle_hints": intent.lifestyle_hints,
            "aesthetic_preferences": getattr(intent, "aesthetic_preferences", []),
            "room_size": self._extract_room_size(intent, room_hint),
            "ambiguous": intent.ambiguous,
            "clarification_needed": intent.needs_clarification,
        }

    @staticmethod
    def _extract_room_size(intent: Any, room_hint: Optional[Dict[str, Any]]) -> Dict:
        """Prefer explicit hint, fall back to parsed intent, fall back to default."""
        if room_hint:
            return room_hint
        # Default 4x5m room
        return {"width": 4.0, "depth": 5.0, "height": 2.7}

    # ==================================================================
    # Layout generation (/design/layout)
    # ==================================================================

    def generate_layout(
        self,
        scene_graph_dict: Dict[str, Any],
        preferred_archetype: Optional[str] = None,
        seed: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Run v2's SequentialWFCGenerator on the scene graph.

        Input: our SceneGraph dict (converted from Pydantic by route)
        Output: placed pieces dict ready to be converted to AssembledScene

        `seed` (optional): RNG seed for variant generation. When provided,
        Python's `random.seed()` is called before the WFC generator runs,
        producing a deterministic-but-different layout than the default.
        This is how the frontend's "Generate variants" feature produces
        3-5 distinct takes of the same furniture set.

        Returns:
          {
            "pieces": [
              {
                "id": "sofa_1",
                "category": "sofa",
                "description": "...",
                "dimensions": {"length": 2.0, "width": 0.9, "height": 0.75},
                "position": {"x": 2.5, "y": 0.5, "z": 0.0},
                "rotation": {"z_angle": 0},
              },
              ...
            ],
            "layout_score": 7.8,
            "score_breakdown": {...},
            "notes": ["Used archetype: focal_point"],
          }
        """
        # v2's SequentialWFCGenerator produces a fully-scored WFC layout with
        # pathfinding, difficulty-sorted placement, and a polish phase. It
        # returns a list of v2 Furniture objects we convert back to our
        # PlacedPiece dict shape. If v2 isn't available or errors, we fall
        # through to the deterministic back-wall fallback.
        if not self.v2_available:
            return self._fallback_layout(scene_graph_dict)

        try:
            from generation.sequential_wfc_generator import SequentialWFCGenerator

            # Seed RNG for variant generation. v2's solver uses `random` for
            # tie-breaks during WFC; seeding it before the run makes output
            # deterministic-per-seed. The variants endpoint uses different
            # seeds for different variants to get meaningfully-different
            # placements of the same furniture set.
            if seed is not None:
                import random
                random.seed(int(seed))

            room = scene_graph_dict["room"]
            # Stash so _openings_to_v2 can use them
            self._layout_room_w = float(room["width_m"])
            self._layout_room_d = float(room["depth_m"])
            v2_room_config = {
                "room_width": self._layout_room_w,
                "room_height": self._layout_room_d,  # v2 uses 'height' for 2D depth
                "wall_height": float(room["height_m"]),
                "doors": self._openings_to_v2(room.get("openings", []), "door"),
                "windows": self._openings_to_v2(room.get("openings", []), "window"),
                "shape": room.get("shape", "rectangle"),
            }

            # v2 expects a list of task dicts (one per furniture type, with count)
            # not a keyed plan. Aggregate our scene-graph pieces by category.
            by_category: Dict[str, int] = {}
            for p in scene_graph_dict.get("pieces", []):
                cat = p.get("category", "unknown")
                by_category[cat] = by_category.get(cat, 0) + 1
            generation_plan = [
                {"type": cat, "count": count}
                for cat, count in by_category.items()
            ]

            if not generation_plan:
                return self._fallback_layout(scene_graph_dict)

            # ─── Specialized strategy invocation (Turn 24) ──────────────
            # Try master/generation/strategies/* first for any category that
            # has a registered specialized placer. Whatever they handle
            # successfully is handed to WFC as "already placed"; unhandled
            # categories are passed to WFC as-is.
            #
            # This produces better placements for common types (bed knows
            # long-wall rule, sofa knows focal-point rule) while still
            # leveraging WFC for the long tail.
            strategy_placed: List[Any] = []
            strategy_notes: List[str] = []
            wfc_plan: List[Dict[str, Any]] = generation_plan
            try:
                from app.services.strategy_invoker import try_specialized_placement
                strategy_placed, wfc_plan, strategy_notes = try_specialized_placement(
                    plan=generation_plan,
                    room_config=v2_room_config,
                    already_placed=[],
                )
            except Exception as e:
                log.warning(f"specialized strategy invocation failed: {e}")
                wfc_plan = generation_plan

            strategy_note = (
                f"Specialized strategies placed {len(strategy_placed)} piece(s): "
                + "; ".join(strategy_notes)
                if strategy_placed
                else "no specialized strategies fired (plan left to WFC)"
            )

            # WFC generator handles the remaining plan items + sees the
            # strategy-placed pieces as existing constraints via its own
            # collision checking when we call it with the combined layout.
            if wfc_plan:
                generator = SequentialWFCGenerator(
                    room_config=v2_room_config,
                    generation_plan=wfc_plan,
                )
                wfc_placed = generator.generate(furniture_plan=wfc_plan) or []
            else:
                wfc_placed = []

            placed = list(strategy_placed) + list(wfc_placed)

            if not placed:
                log.info("v2 WFC returned empty layout; falling back")
                return self._fallback_layout(scene_graph_dict)

            # Score via v2's LayoutEvaluator if present
            score_data = self._score_layout(placed, v2_room_config)

            return {
                "pieces": [self._v2_piece_to_dict(p) for p in placed],
                "layout_score": score_data.get("total"),
                "score_breakdown": score_data,
                "notes": [
                    f"Generated with v2 SequentialWFCGenerator (archetype: {preferred_archetype or 'auto'})",
                    f"{len(placed)} pieces placed",
                    strategy_note,
                ],
            }
        except Exception as e:
            log.warning(f"v2 WFC layout failed ({e}); falling back to deterministic placement")
            return self._fallback_layout(scene_graph_dict)

    def _openings_to_v2(
        self, openings: List[Dict], kind: str
    ) -> List[List[float]]:
        """
        Convert our wall-based openings to v2's [x, y, w, h] rectangles.

        Our openings look like:
          {"kind": "door"|"window", "wall": "north"|"south"|"east"|"west",
           "offset": 1.5, "width": 0.9, "height": 2.1}

        v2 expects a rectangle on the floor plan:
          [x, y, w, h]  — bottom-left + size in METERS

        Room is width_m (x-axis) × depth_m (y-axis), with walls:
          - south: y=0
          - north: y=depth
          - west:  x=0
          - east:  x=width
        """
        # We need room dims to place north/east openings correctly.
        # Callers always have them in scope; stash on self in generate_layout.
        room_w = getattr(self, "_layout_room_w", 4.0)
        room_d = getattr(self, "_layout_room_d", 5.0)

        result: List[List[float]] = []
        for o in openings:
            if o.get("kind") != kind:
                continue
            wall = o.get("wall", "south")
            offset = float(o.get("x_offset", o.get("offset", 0.0)))
            w = float(o.get("width", 0.9))
            thickness = 0.1  # visual thickness of the opening rectangle

            if wall == "south":
                x, y = offset, 0.0
                result.append([x, y, w, thickness])
            elif wall == "north":
                x, y = offset, room_d - thickness
                result.append([x, y, w, thickness])
            elif wall == "west":
                x, y = 0.0, offset
                result.append([x, y, thickness, w])
            elif wall == "east":
                x, y = room_w - thickness, offset
                result.append([x, y, thickness, w])
            else:
                # Fallback: put at origin
                result.append([0.0, 0.0, w, thickness])

        # v2's SingleItemPlacer crashes if doors=[] and it tries doors[0],
        # so seed one door at the south wall midpoint if none provided.
        if not result and kind == "door":
            result.append([max(0.0, room_w / 2 - 0.45), 0.0, 0.9, thickness])

        return result

    @staticmethod
    def _build_v2_plan(scene_graph: Dict[str, Any]) -> Dict[str, Any]:
        """Convert our SceneGraph to v2's furniture_plan.yaml format."""
        return {
            "furniture_list": [
                {
                    "instance_id": p["id"],
                    "type": p["category"],
                    "spec": {
                        "width": p["dimensions_hint"]["length"],
                        "height": p["dimensions_hint"]["width"],
                    },
                    "constraints": {},  # relations converted separately
                }
                for p in scene_graph["pieces"]
            ],
        }

    @staticmethod
    def _v2_piece_to_dict(piece: Any) -> Dict[str, Any]:
        """
        Convert v2's Furniture object to our PlacedPiece dict.

        v2's coordinate system:
          - piece.x, piece.y   : bottom-left in METERS
          - piece.width, .height: in GRID CELLS (0.5m each by default)
          - piece.rotation     : degrees

        Our PlacedPiece uses:
          - position.x, .y, .z : CENTER in METERS
          - dimensions         : length/width/height in METERS
        """
        grid_m = 0.5  # v2's GRID_METERS
        # Convert grid-cell dims to meters
        w_m = float(piece.width) * grid_m
        h_m = float(piece.height) * grid_m

        return {
            "id": getattr(piece, "id", f"piece_{id(piece)}"),
            "category": str(getattr(piece, "type", "unknown")).replace("FurnitureType.", "").lower(),
            "description": "",  # filled by LLM layer; v2 doesn't track descriptions
            "dimensions": {
                "length": w_m,
                "width": h_m,
                "height": 0.75,  # v2 is 2D; reasonable plan-view default
            },
            "position": {
                "x": float(piece.x) + w_m / 2,  # bottom-left → center
                "y": float(piece.y) + h_m / 2,
                "z": 0.0,
            },
            "rotation": {"z_angle": float(getattr(piece, "rotation", 0.0))},
            "is_on_floor": True,
        }

    def _score_layout(self, layout: List[Any], room_config: Dict) -> Dict[str, float]:
        """Run v2's layout scorer if available."""
        try:
            from evaluation.scorer import RuleIntegratedScorer

            scorer = RuleIntegratedScorer(room_config)
            return scorer.calculate_dynamic_score(layout)
        except Exception as e:
            log.warning(f"Scoring failed: {e}")
            return {}

    # ==================================================================
    # Refinement (/design/refine)
    # ==================================================================

    def refine_layout(
        self,
        current_scene: Dict[str, Any],
        action: str,
        target_piece_id: Optional[str],
        instruction: str,
    ) -> Dict[str, Any]:
        """
        Apply a refinement to the current scene.

        Delegates to v2's WhatIfAnalyzer for add/remove/replace,
        or v2's RefinementHandler for move/style changes.
        """
        if not self.v2_available:
            return self._fallback_refine(current_scene, action, instruction)

        # TODO: full implementation dispatches to v2 analyzers
        # For now return the scene unchanged with a note
        return {
            "pieces": current_scene["pieces"],
            "changes_made": [f"[stub] would apply {action}: {instruction}"],
            "warnings": [],
        }

    # ==================================================================
    # Static config endpoints (/design/archetypes, /design/profiles)
    # ==================================================================

    def get_archetypes(self) -> Dict[str, Any]:
        """Load v2's layout_archetypes.yaml."""
        return self._load_yaml("layout_archetypes.yaml", default={})

    def get_lifestyle_profiles(self) -> Dict[str, Any]:
        """Load v2's lifestyle_profiles.yaml."""
        return self._load_yaml("lifestyle_profiles.yaml", default={})

    def get_aesthetic_profiles(self) -> Dict[str, Any]:
        """Load v2's aesthetic_profiles.yaml."""
        return self._load_yaml("aesthetic_profiles.yaml", default={})

    def _load_yaml(self, filename: str, default: Any) -> Any:
        """Load a YAML config from v2's configs directory."""
        if not self.v2_available:
            return default

        try:
            import yaml

            # v2 sits at sys.path[0] — configs are under configs/
            configs_dir = os.path.join(os.path.dirname(__file__), "..", "..", "v2_bundle", "configs")
            path = os.path.join(configs_dir, filename)
            if not os.path.exists(path):
                log.warning(f"Config not found: {path}")
                return default
            with open(path, "r", encoding="utf-8") as f:
                return yaml.safe_load(f)
        except Exception as e:
            log.error(f"Failed to load {filename}: {e}")
            return default

    # ==================================================================
    # Fallback stubs — used when v2 is unavailable
    # ==================================================================

    def _fallback_intent(self, prompt: str, room_hint: Optional[Dict]) -> Dict:
        """A plausible stub response when v2 isn't loaded."""
        log.warning("fallback intent parse — v2 unavailable")
        return {
            "furniture": [
                {"type": "sofa", "constraints": {}},
                {"type": "coffee_table", "constraints": {}},
            ],
            "lifestyle_hints": [],
            "aesthetic_preferences": ["modern"],
            "room_size": room_hint or {"width": 4.0, "depth": 5.0, "height": 2.7},
            "ambiguous": False,
            "clarification_needed": [],
        }

    def _fallback_layout(self, scene_graph: Dict) -> Dict:
        """
        Grid-based fallback placement. Not great, but doesn't crash.
        Every piece gets a cell in a grid; no collision handling beyond
        not overlapping cell boundaries.
        """
        log.warning("fallback layout generation — v2 unavailable")
        pieces = scene_graph["pieces"]
        room = scene_graph["room"]

        # Simple grid: arrange pieces in a grid over the room
        cols = max(2, int(room["width_m"] / 1.5))
        rows = max(2, int(room["depth_m"] / 1.5))
        cell_w = room["width_m"] / cols
        cell_d = room["depth_m"] / rows

        placed = []
        for i, p in enumerate(pieces):
            col = i % cols
            row = i // cols
            if row >= rows:
                break
            placed.append({
                "id": p["id"],
                "category": p["category"],
                "description": p["description"],
                "dimensions": p["dimensions_hint"],
                "position": {
                    "x": col * cell_w + cell_w / 2,
                    "y": row * cell_d + cell_d / 2,
                    "z": 0.0,
                },
                "rotation": {"z_angle": 0.0},
                "is_on_floor": True,
            })

        return {
            "pieces": placed,
            "layout_score": 5.0,  # middling
            "score_breakdown": {"fallback": True},
            "notes": ["Using fallback grid layout — v2 unavailable"],
        }

    def _fallback_refine(self, scene: Dict, action: str, instruction: str) -> Dict:
        log.warning("fallback refine — v2 unavailable")
        return {
            "pieces": scene["pieces"],
            "changes_made": [f"[fallback] requested {action}: {instruction} — no-op"],
            "warnings": ["v2 unavailable, refinement not applied"],
        }
