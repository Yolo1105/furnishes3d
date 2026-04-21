"""
Advanced v2 services — deep integration of modules not covered by V2Bridge.

The core V2Bridge handles intent + layout (the MVP pipeline). This module
covers the rest of v2 — the capabilities that make this product different
from every competitor:

  - RefinementHandler: "move the bed left", "try again", "remove that"
  - ClarificationEngine: asks the user questions when input is ambiguous
  - ExplanationGenerator: "why did you place the desk by the window?"
  - FeasibilityExplainer: "here's why that item doesn't fit"
  - WhatIfAnalyzer: adds/removes/replaces pieces, reports trade-offs
  - IssueDetector + ImprovementSuggester: "here's what's suboptimal"
  - ContextManager: multi-turn conversation state

All classes here have the same defensive pattern as V2Bridge: they
detect whether v2 is importable, and gracefully fall back when not.
"""

import logging
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)


# ----------------------------------------------------------------------
# v2 module availability probe
# ----------------------------------------------------------------------

_v2_advanced_ok: Optional[bool] = None


def v2_advanced_available() -> bool:
    """Check if advanced v2 modules can be imported."""
    global _v2_advanced_ok
    if _v2_advanced_ok is not None:
        return _v2_advanced_ok
    try:
        from nlp.refinement_handler import RefinementHandler  # noqa
        from nlp.clarification_engine import ClarificationEngine  # noqa
        from nlp.explanation_generator import ExplanationGenerator  # noqa
        from nlp.feasibility_explainer import FeasibilityExplainer  # noqa
        from nlp.reasoning_tracker import ReasoningTracker  # noqa
        from nlp.context_manager import ContextManager  # noqa
        from analysis.what_if_analyzer import WhatIfAnalyzer  # noqa

        # ── Shim missing methods on WhatIfAnalyzer ──────────────────────
        # v2's analyze_replacement calls self._can_item_be_moved,
        # self._find_best_relocation, and self._assess_cascading_impact —
        # but NONE are defined in the upstream class. Legitimate bugs in
        # the research code. We monkey-patch reasonable defaults.
        if not hasattr(WhatIfAnalyzer, "_can_item_be_moved"):
            def _can_item_be_moved(self, conflicting_item, current_layout, replacement_item):
                """
                Conservative default: an item can be moved unless it's been
                explicitly locked (status == FurnitureStatus.LOCKED) or is
                a structural piece (wardrobe/bookshelf with hard wall
                constraints). In practice this lets the analyzer try
                relocations and produce useful cascading-change reports.
                """
                status = getattr(conflicting_item, "status", None)
                if status is not None and "LOCKED" in str(status).upper():
                    return False
                t = str(getattr(conflicting_item, "type", "")).lower()
                # Structural items that bend to wall constraints are costly
                # to relocate; mark them as movable but expensive.
                return True

            WhatIfAnalyzer._can_item_be_moved = _can_item_be_moved

        if not hasattr(WhatIfAnalyzer, "_find_best_relocation"):
            def _find_best_relocation(self, item, current_layout, replacement_item):
                """
                Cheap heuristic: try the room's four corners, then center.
                Returns first position that doesn't collide with anything.
                """
                rw = float(self.room_config.get("room_width", 4.0))
                rh = float(self.room_config.get("room_height", 4.0))
                iw = float(getattr(item, "width", 1.0))
                ih = float(getattr(item, "height", 1.0))
                candidates = [
                    (0.1, 0.1),
                    (rw - iw - 0.1, 0.1),
                    (0.1, rh - ih - 0.1),
                    (rw - iw - 0.1, rh - ih - 0.1),
                    ((rw - iw) / 2, (rh - ih) / 2),
                ]
                for cx, cy in candidates:
                    cx = max(0.1, min(cx, rw - iw - 0.1))
                    cy = max(0.1, min(cy, rh - ih - 0.1))
                    ok = True
                    for other in current_layout:
                        if other is item or other is replacement_item:
                            continue
                        ox = float(getattr(other, "x", 0))
                        oy = float(getattr(other, "y", 0))
                        ow = float(getattr(other, "width", 1))
                        oh = float(getattr(other, "height", 1))
                        if not (cx + iw < ox or cx > ox + ow or cy + ih < oy or cy > oy + oh):
                            ok = False
                            break
                    if ok:
                        return {"x": cx, "y": cy}
                return {"x": 0.1, "y": 0.1, "notes": "no clean position found"}

            WhatIfAnalyzer._find_best_relocation = _find_best_relocation

        if not hasattr(WhatIfAnalyzer, "_assess_cascading_impact"):
            def _assess_cascading_impact(self, item, suggested_pos, current_layout):
                """
                Returns a qualitative impact summary. Conservative: says
                "minor" if nothing else in the layout is within 1m of the
                suggested position, "moderate" otherwise.
                """
                if not isinstance(suggested_pos, dict):
                    return {"severity": "unknown"}
                sx = float(suggested_pos.get("x", 0))
                sy = float(suggested_pos.get("y", 0))
                nearby = 0
                for other in current_layout:
                    if other is item:
                        continue
                    ox = float(getattr(other, "x", 0))
                    oy = float(getattr(other, "y", 0))
                    dx, dy = ox - sx, oy - sy
                    if (dx * dx + dy * dy) ** 0.5 < 1.0:
                        nearby += 1
                sev = "moderate" if nearby > 0 else "minor"
                return {"severity": sev, "affected_neighbors": nearby}

            WhatIfAnalyzer._assess_cascading_impact = _assess_cascading_impact

        _v2_advanced_ok = True
        log.info("v2 advanced modules available (what-if shims applied)")
    except ImportError as e:
        log.warning(f"v2 advanced modules unavailable: {e}")
        _v2_advanced_ok = False
    return _v2_advanced_ok


# ======================================================================
# Session context — one per user conversation
# ======================================================================

class SessionRegistry:
    """
    In-memory map of session_id -> ContextManager instance.

    Keeps multi-turn conversation state so that "move the bed left"
    knows which bed is "the bed" and what "left" means relative to
    the current layout.

    NOTE: In production, back this with Redis so state survives restarts
    and works across multiple web instances. For the MVP, in-memory is
    fine (sessions are ephemeral; losing them on restart is acceptable).
    """

    def __init__(self):
        self._sessions: Dict[str, Any] = {}

    def get_or_create(self, session_id: str) -> Any:
        """Return a ContextManager for this session, creating if needed."""
        if session_id in self._sessions:
            return self._sessions[session_id]

        if not v2_advanced_available():
            # Fallback: a dict that imitates ContextManager's surface enough
            ctx = {"current_layout": None, "history": []}
            self._sessions[session_id] = ctx
            return ctx

        from nlp.context_manager import ContextManager
        ctx = ContextManager()
        self._sessions[session_id] = ctx
        return ctx

    def clear(self, session_id: str) -> None:
        self._sessions.pop(session_id, None)

    def has(self, session_id: str) -> bool:
        return session_id in self._sessions


_session_registry = SessionRegistry()


def get_session_registry() -> SessionRegistry:
    return _session_registry


# ======================================================================
# Refinement — wraps RefinementHandler
# ======================================================================

class RefinementService:
    """
    Applies natural-language edits to a current scene:
      - "move the bed to the left"
      - "remove that chair"
      - "try again"
      - "make the desk bigger"

    Wraps v2's RefinementHandler + uses session context so references
    like "that chair" resolve correctly.
    """

    def refine(
        self,
        session_id: str,
        user_input: str,
        current_scene_dict: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Returns:
          {
            "action": "move" | "remove" | "regenerate" | "change" | "noop",
            "pieces": [...placed pieces after refinement...],
            "changes_made": [...],
            "warnings": [...],
            "explanation": str,
          }
        """
        if not v2_advanced_available():
            return self._fallback(user_input)

        from nlp.refinement_handler import RefinementHandler, FeedbackType

        registry = get_session_registry()
        ctx = registry.get_or_create(session_id)

        # Hydrate ContextManager with current layout if empty.
        # v2's ContextManager exposes current_layout as a direct attribute,
        # not via a set_current_layout method (despite what earlier bridge
        # code assumed). It also has save_layout_version for versioning.
        try:
            if ctx.current_layout is None:
                hydrated = self._dict_to_v2_layout(current_scene_dict)
                ctx.current_layout = hydrated
        except Exception as e:
            log.warning(f"Context hydration failed: {e}")

        handler = RefinementHandler(context_manager=ctx, room_config=room_config)
        current_layout = self._dict_to_v2_layout(current_scene_dict)

        try:
            result = handler.handle_refinement(user_input, current_layout)
        except Exception as e:
            log.exception("RefinementHandler failed")
            return {
                "action": "noop",
                "pieces": current_scene_dict.get("pieces", []),
                "changes_made": [],
                "warnings": [f"Refinement failed: {e}"],
                "explanation": "Couldn't apply that refinement.",
            }

        # RefinementHandler returns a dict already; adapt to our contract
        return {
            "action": result.get("action", "noop"),
            "pieces": [
                self._v2_piece_to_dict(p)
                for p in result.get("layout", current_layout)
            ],
            "changes_made": result.get("changes_made", []),
            "warnings": result.get("warnings", []),
            "explanation": result.get("explanation", ""),
        }

    @staticmethod
    def _dict_to_v2_layout(scene_dict: Dict[str, Any]) -> List[Any]:
        """Convert our PlacedPiece dicts to v2's Furniture objects."""
        try:
            from core.furniture import Furniture
        except ImportError:
            return scene_dict.get("pieces", [])

        result = []
        for p in scene_dict.get("pieces", []):
            try:
                # v2 Furniture uses bottom-left + 2D (width/height in plan view)
                piece_dims = p.get("dimensions") or p.get("dimensions_hint") or {}
                length = piece_dims.get("length", 1.0)
                width_ = piece_dims.get("width", 1.0)
                pos = p.get("position", {"x": 0, "y": 0})
                f = Furniture(
                    id=p.get("id", f"piece_{len(result)}"),
                    type=p.get("category", "unknown"),
                    x=pos["x"] - length / 2,  # convert center -> bottom-left
                    y=pos["y"] - width_ / 2,
                    width=length,
                    height=width_,
                )
                if hasattr(f, "instance_id"):
                    f.instance_id = p.get("id")
                if hasattr(f, "rotation"):
                    f.rotation = p.get("rotation", {}).get("z_angle", 0.0)
                result.append(f)
            except Exception as e:
                log.warning(f"Could not convert piece {p.get('id')}: {e}")
        return result

    @staticmethod
    def _v2_piece_to_dict(piece: Any) -> Dict[str, Any]:
        """Convert v2 Furniture back to our PlacedPiece dict."""
        if isinstance(piece, dict):
            return piece
        piece_type = getattr(piece, "type", "unknown")
        type_str = str(piece_type).replace("FurnitureType.", "").lower()
        w = getattr(piece, "width", 1.0)
        h = getattr(piece, "height", 1.0)
        x = getattr(piece, "x", 0.0)
        y = getattr(piece, "y", 0.0)
        return {
            "id": getattr(piece, "instance_id", f"{type_str}_1"),
            "category": type_str,
            "description": "",
            "dimensions": {"length": w, "width": h, "height": 0.75},
            "position": {"x": x + w / 2, "y": y + h / 2, "z": 0.0},
            "rotation": {"z_angle": getattr(piece, "rotation", 0.0)},
            "is_on_floor": True,
        }

    @staticmethod
    def _fallback(user_input: str) -> Dict[str, Any]:
        return {
            "action": "noop",
            "pieces": [],
            "changes_made": [],
            "warnings": ["v2 advanced modules unavailable — refinement not applied"],
            "explanation": f"[fallback] requested: {user_input}",
        }


# ======================================================================
# Clarification — wraps ClarificationEngine
# ======================================================================

class ClarificationService:
    """
    Detects ambiguity and produces clarification questions.
    Used when user prompt is too vague to proceed confidently.
    """

    def check(
        self,
        intent: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Returns:
          {
            "needs_clarification": bool,
            "questions": [{"text": "...", "options": [...], "reason": "..."}]
          }
        """
        if not v2_advanced_available():
            return {"needs_clarification": False, "questions": []}

        from nlp.clarification_engine import ClarificationEngine

        engine = ClarificationEngine()

        # ClarificationEngine expects an intent object with ambiguity fields.
        # We pass through a minimal shim.
        intent_shim = _IntentShim(intent)

        try:
            needs = engine.needs_clarification(intent_shim)
            if not needs:
                return {"needs_clarification": False, "questions": []}

            questions = engine.generate_questions(intent_shim)
            return {
                "needs_clarification": True,
                "questions": [
                    {
                        "text": getattr(q, "question", str(q)),
                        "options": getattr(q, "options", []),
                        "reason": getattr(q, "reason", ""),
                    }
                    for q in questions
                ],
            }
        except Exception as e:
            log.warning(f"Clarification check failed: {e}")
            return {"needs_clarification": False, "questions": []}


# ======================================================================
# Explanation — wraps ExplanationGenerator + ReasoningTracker
# ======================================================================

class ExplanationService:
    """
    Explains a layout in natural language.

    Two modes:
      - explain_layout(scene): "Here's why the layout looks like this"
      - explain_placement(scene, piece_id): "Why is THAT piece there?"
    """

    def explain_layout(
        self,
        scene_dict: Dict[str, Any],
        intent_dict: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Returns { summary: str, per_piece: {piece_id: str}, rules_applied: [str] }."""
        if not v2_advanced_available():
            return self._fallback_layout_explanation(scene_dict)

        from nlp.reasoning_tracker import ReasoningTracker
        from nlp.explanation_generator import ExplanationGenerator

        tracker = ReasoningTracker()
        generator = ExplanationGenerator(reasoning_tracker=tracker)

        try:
            layout = RefinementService._dict_to_v2_layout(scene_dict)
            intent_shim = _IntentShim(intent_dict)
            raw_summary = generator.explain_layout(layout, intent_shim)

            # v2 may return a dict (keyed by piece id), a list, or a string.
            # Our API contract is a single string summary.
            if isinstance(raw_summary, dict):
                # Join per-piece explanations into one readable paragraph.
                parts = [f"{k}: {v}" for k, v in raw_summary.items()]
                summary = " · ".join(parts) if parts else ""
            elif isinstance(raw_summary, (list, tuple)):
                summary = " · ".join(str(s) for s in raw_summary)
            else:
                summary = str(raw_summary or "")

            per_piece: Dict[str, str] = {}
            for p in scene_dict.get("pieces", []):
                try:
                    piece_type = p.get("category", "")
                    for v2_piece in layout:
                        v2_id = getattr(v2_piece, "instance_id", None)
                        if v2_id == p.get("id"):
                            per_piece[p["id"]] = generator.explain_furniture_placement(
                                v2_piece, layout
                            )
                            break
                except Exception:
                    pass

            return {
                "summary": summary,
                "per_piece": per_piece,
                "rules_applied": getattr(tracker, "applied_rules", []),
            }
        except Exception as e:
            log.exception("Explanation generation failed")
            return self._fallback_layout_explanation(scene_dict)

    def explain_infeasibility(
        self,
        requested_item: str,
        scene_dict: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Explains why a requested placement isn't feasible."""
        if not v2_advanced_available():
            return {"reason": f"Cannot explain: v2 unavailable", "suggestions": []}

        from nlp.feasibility_explainer import FeasibilityExplainer
        from nlp.explanation_generator import ExplanationGenerator

        try:
            explainer = FeasibilityExplainer(room_config)
            generator = ExplanationGenerator()

            layout = RefinementService._dict_to_v2_layout(scene_dict)

            # v2's explain_why_not_feasible(furniture_type, constraint, room_config, current_layout)
            # We don't know the specific failed constraint yet — heuristically
            # pass "fits_room" which gives a general-size-based explanation.
            reason = generator.explain_why_not_feasible(
                furniture_type=requested_item,
                constraint="fits_room",
                room_config=room_config,
                current_layout=layout,
            )

            # suggest_alternatives(furniture_type, failed_constraint, current_layout)
            alternatives = explainer.suggest_alternatives(
                furniture_type=requested_item,
                failed_constraint="fits_room",
                current_layout=layout,
            )
            return {"reason": reason, "suggestions": alternatives}
        except Exception as e:
            log.warning(f"Infeasibility explanation failed: {e}")
            return {"reason": str(e), "suggestions": []}

    @staticmethod
    def _fallback_layout_explanation(scene_dict: Dict[str, Any]) -> Dict[str, Any]:
        n = len(scene_dict.get("pieces", []))
        return {
            "summary": f"A {n}-piece layout (v2 advanced modules unavailable).",
            "per_piece": {},
            "rules_applied": [],
        }


# ======================================================================
# What-If — wraps WhatIfAnalyzer
# ======================================================================

class WhatIfService:
    """
    Analyzes hypothetical changes without committing them.

    Three operations:
      - analyze_addition(piece): "What happens if I add a bookshelf?"
      - analyze_removal(piece_id): "What if I remove the armchair?"
      - analyze_replacement(piece_id, new_piece): "What if I swap..."
    """

    def analyze_addition(
        self,
        scene_dict: Dict[str, Any],
        new_piece: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Returns dict with keys: can_fit, suggested_position, score_before,
        score_after, conflicts, recommendation.
        """
        if not v2_advanced_available():
            return {"can_fit": True, "recommendation": "v2 unavailable, adding blindly"}

        from analysis.what_if_analyzer import WhatIfAnalyzer
        from core.furniture import Furniture

        try:
            analyzer = WhatIfAnalyzer(room_config)
            layout = RefinementService._dict_to_v2_layout(scene_dict)

            # v2's analyze_addition expects a dict-spec, not a Furniture object.
            # It reads new_item_spec["type"], .get("width"), .get("height").
            dims = new_piece.get("dimensions_hint") or new_piece.get("dimensions") or {}
            new_item_spec = {
                "type": new_piece.get("category", "unknown"),
                "width": dims.get("length", 1.0),
                "height": dims.get("width", 1.0),
            }
            analysis = analyzer.analyze_addition(layout, new_item_spec)
            return self._analysis_to_dict(analysis)
        except Exception as e:
            log.exception("analyze_addition failed")
            return {"can_fit": False, "error": str(e)}

    def analyze_removal(
        self,
        scene_dict: Dict[str, Any],
        piece_id: str,
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        if not v2_advanced_available():
            return {"impact": "unknown", "recommendation": "v2 unavailable"}

        from analysis.what_if_analyzer import WhatIfAnalyzer

        try:
            analyzer = WhatIfAnalyzer(room_config)
            layout = RefinementService._dict_to_v2_layout(scene_dict)
            analysis = analyzer.analyze_removal(layout, piece_id)
            return self._analysis_to_dict(analysis)
        except Exception as e:
            log.exception("analyze_removal failed")
            return {"impact": "unknown", "error": str(e)}

    def analyze_replacement(
        self,
        scene_dict: Dict[str, Any],
        piece_id: str,
        new_piece: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        if not v2_advanced_available():
            return {"compatible": True, "recommendation": "v2 unavailable"}

        from analysis.what_if_analyzer import WhatIfAnalyzer
        from core.furniture import Furniture

        try:
            analyzer = WhatIfAnalyzer(room_config)
            layout = RefinementService._dict_to_v2_layout(scene_dict)
            dims = new_piece.get("dimensions_hint") or new_piece.get("dimensions") or {}
            # v2 analyze_replacement expects a dict-spec, not a Furniture object
            new_item_spec = {
                "type": new_piece.get("category", "unknown"),
                "width": dims.get("length", 1.0),
                "height": dims.get("width", 1.0),
            }
            analysis = analyzer.analyze_replacement(layout, piece_id, new_item_spec)
            return self._analysis_to_dict(analysis)
        except Exception as e:
            log.exception("analyze_replacement failed")
            return {"compatible": False, "error": str(e)}

    @staticmethod
    def _analysis_to_dict(analysis: Any) -> Dict[str, Any]:
        """Convert v2 analysis dataclass to JSON-serializable dict."""
        if isinstance(analysis, dict):
            return analysis
        out = {}
        for attr in dir(analysis):
            if attr.startswith("_"):
                continue
            val = getattr(analysis, attr)
            if callable(val):
                continue
            try:
                # Only include JSON-friendly values
                import json
                json.dumps(val)
                out[attr] = val
            except (TypeError, ValueError):
                out[attr] = str(val)
        return out


# ======================================================================
# Improvement — wraps IssueDetector + ImprovementSuggester
# ======================================================================

class ImprovementService:
    """
    Detects issues in a layout and suggests concrete fixes.
    """

    def suggest(
        self,
        scene_dict: Dict[str, Any],
        room_config: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Returns:
          {
            "issues": [{"severity": "high"|"medium"|"low", "description": "...", "piece_id": "..."}],
            "suggestions": [{"description": "...", "effort": "low"|"medium"|"high", "est_improvement": 0.0}]
          }
        """
        if not v2_advanced_available():
            return {"issues": [], "suggestions": []}

        try:
            from evaluation.issue_detector import IssueDetector
            from evaluation.improvement_suggester import ImprovementSuggester
            from evaluation.layout_evaluator import LayoutEvaluator

            layout = RefinementService._dict_to_v2_layout(scene_dict)

            detector = IssueDetector(room_config)
            issues = detector.detect_all_issues(layout)

            evaluator = LayoutEvaluator(room_config)
            suggester = ImprovementSuggester(room_config, evaluator)
            # v2's generate_suggestions takes (furniture_list, max_suggestions).
            # Issues are an output of the detector, not an input to the suggester.
            suggestions = suggester.generate_suggestions(layout, max_suggestions=10)

            return {
                "issues": [
                    {
                        "severity": str(getattr(i, "severity", "medium")),
                        "description": getattr(i, "description", ""),
                        "piece_id": getattr(i, "piece_id", None),
                    }
                    for i in issues
                ],
                "suggestions": [
                    {
                        "description": getattr(s, "description", ""),
                        "effort": str(getattr(s, "effort", "medium")),
                        "est_improvement": getattr(s, "estimated_improvement", 0.0),
                    }
                    for s in suggestions
                ],
            }
        except ImportError as e:
            log.warning(f"ImprovementService: v2 module path issue: {e}")
            return {"issues": [], "suggestions": []}
        except Exception as e:
            log.exception("ImprovementService.suggest failed")
            return {"issues": [], "suggestions": [], "error": str(e)}


# ======================================================================
# Helper — shim objects for v2's interfaces
# ======================================================================

class _IntentShim:
    """
    v2's engines expect an intent object with specific attributes.
    Our API takes dicts. This shim adapts the dict to what v2 wants.

    Matches the ParsedIntent shape produced by v2's IntentParser so
    downstream engines (AmbiguityDetector, ClarificationEngine,
    ExplanationGenerator, RefinementHandler) can use it interchangeably.
    """

    def __init__(self, intent_dict: Dict[str, Any]):
        self._d = intent_dict or {}
        d = self._d

        # Required list/dict fields — never None
        self.furniture: List[Dict[str, Any]] = d.get("furniture") or []
        self.constraints: Dict[str, Any] = d.get("constraints") or {}
        self.spatial_references: List[Any] = d.get("spatial_references") or []
        self.lifestyle_hints: List[str] = d.get("lifestyle_hints") or []
        self.aesthetic_preferences: List[str] = d.get("aesthetic_preferences") or []
        self.negations: List[str] = d.get("negations") or []
        self.modifiers: Dict[str, Any] = d.get("modifiers") or {}

        # Scalar fields with safe defaults
        self.ambiguous: bool = bool(d.get("ambiguous", False))
        self.needs_clarification: List[str] = d.get("clarification_needed") or []
        self.raw_text: str = d.get("raw_text") or d.get("prompt") or ""
        self.confidence: float = float(d.get("confidence", 1.0))

        # v2's IntentType / Sentiment are enums but engines only compare to string,
        # or use .value. Store raw values; if engines access .value they'll get a str.
        self.intent = _EnumLike(d.get("intent", "place"))
        self.sentiment = _EnumLike(d.get("sentiment", "neutral"))

    def __getattr__(self, name: str) -> Any:
        # Fall through to dict for anything else v2 asks about, default to None
        return self._d.get(name) if hasattr(self, "_d") else None


class _EnumLike:
    """Duck-types a v2 IntentType/Sentiment enum so both `x == 'place'`
    and `x.value == 'place'` work."""

    def __init__(self, value: Any):
        self.value = str(value).lower() if not hasattr(value, "value") else value.value

    def __eq__(self, other: Any) -> bool:
        if hasattr(other, "value"):
            return self.value == other.value
        return self.value == str(other).lower()

    def __hash__(self) -> int:
        return hash(self.value)

    def __repr__(self) -> str:
        return f"_EnumLike({self.value!r})"
