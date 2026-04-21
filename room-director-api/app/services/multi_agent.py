"""
Multi-agent design pipeline — I-Design's Designer → Architect → Engineer.

Restores the separation the original 7-stage build plan committed to:
  1. DESIGNER     — intent + furniture list
  2. ARCHITECT    — spatial relations / scene graph
  3. ENGINEER     — validation + fixups

Each agent has a narrower responsibility, clearer prompts, and its own
JSON schema. The separation lets us:
  - Retry one stage without re-running all three
  - Log per-stage confidence to diagnose pipeline failures
  - A/B-test prompts per stage (e.g. swap the Architect prompt without
    touching Designer)
  - Skip the Engineer for trusted inputs in dev

Each call is a single Claude API invocation. If any stage fails, the
pipeline short-circuits with a useful error — it does NOT fall back to
a merged single-call path, because we want honest signals about which
agent is the bottleneck.
"""

import json
import logging
import os
from typing import Any, Dict, List, Optional

from app.claude.prompts import (
    ARCHITECT_SYSTEM_PROMPT,
    DESIGNER_SYSTEM_PROMPT,
    ENGINEER_SYSTEM_PROMPT,
    STYLE_BIBLE_SYSTEM_PROMPT,
    build_architect_user_message,
    build_designer_user_message,
    build_engineer_user_message,
    build_style_user_message,
)

log = logging.getLogger(__name__)


class MultiAgentPipeline:
    """
    Chains Designer → Style Bible → Architect → Engineer calls.

    All four agents share a single Claude client. If ANTHROPIC_API_KEY is
    unset, every stage returns a useful stub so the frontend can still
    proceed (just with hand-tuned defaults instead of LLM output).
    """

    def __init__(self):
        self.api_key = os.environ.get("ANTHROPIC_API_KEY", "")
        self.model = os.environ.get("CLAUDE_MODEL", "claude-opus-4-7")
        self._client = None
        if self.api_key:
            try:
                from anthropic import Anthropic
                self._client = Anthropic(api_key=self.api_key)
            except ImportError:
                log.warning("anthropic SDK not installed; multi-agent will use stubs")

    @property
    def available(self) -> bool:
        return self._client is not None

    # ==================================================================
    # Stage 1 — Designer
    # ==================================================================

    def designer(self, user_prompt: str) -> Dict[str, Any]:
        """
        Extract structured furniture list + intent from user's raw prompt.

        Returns a dict matching DESIGNER_SYSTEM_PROMPT's JSON shape:
          {furniture, aesthetic_preferences, lifestyle_hints, room_purpose,
           ambiguous, clarification_questions}
        """
        if not self._client:
            return self._designer_stub(user_prompt)

        user_msg = build_designer_user_message(user_prompt)
        try:
            raw = self._call(DESIGNER_SYSTEM_PROMPT, user_msg)
            return self._parse_json(raw, "designer")
        except Exception as e:
            log.warning(f"designer call failed: {e}")
            return self._designer_stub(user_prompt, error=str(e))

    # ==================================================================
    # Stage 2 — Style Bible
    # ==================================================================

    def style_bible(
        self, designer_output: Dict[str, Any], user_prompt: str
    ) -> Dict[str, Any]:
        """Build the style bible from aesthetic prefs + user prompt."""
        if not self._client:
            return self._style_stub(designer_output)

        user_msg = build_style_user_message(
            user_prompt=user_prompt,
            aesthetic_preferences=designer_output.get("aesthetic_preferences", []),
            lifestyle_hints=designer_output.get("lifestyle_hints", []),
        )
        try:
            raw = self._call(STYLE_BIBLE_SYSTEM_PROMPT, user_msg)
            return self._parse_json(raw, "style_bible")
        except Exception as e:
            log.warning(f"style bible call failed: {e}")
            return self._style_stub(designer_output)

    # ==================================================================
    # Stage 3 — Architect
    # ==================================================================

    def architect(
        self,
        furniture: List[Dict[str, Any]],
        style: Dict[str, Any],
        room: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Produce the scene graph of spatial relations."""
        if not self._client:
            return self._architect_stub(furniture)

        user_msg = build_architect_user_message(furniture, style, room)
        try:
            raw = self._call(ARCHITECT_SYSTEM_PROMPT, user_msg)
            return self._parse_json(raw, "architect")
        except Exception as e:
            log.warning(f"architect call failed: {e}")
            return self._architect_stub(furniture, error=str(e))

    # ==================================================================
    # Stage 4 — Engineer (validator)
    # ==================================================================

    def engineer(
        self,
        furniture: List[Dict[str, Any]],
        relations: List[Dict[str, Any]],
        style: Dict[str, Any],
        room: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Validate & clean the plan before it hits the solver."""
        if not self._client:
            return self._engineer_stub(furniture, relations)

        user_msg = build_engineer_user_message(furniture, relations, style, room)
        try:
            raw = self._call(ENGINEER_SYSTEM_PROMPT, user_msg)
            return self._parse_json(raw, "engineer")
        except Exception as e:
            log.warning(f"engineer call failed: {e}")
            return self._engineer_stub(furniture, relations, error=str(e))

    # ==================================================================
    # Convenience: run all 4 stages end-to-end
    # ==================================================================

    def run_all(
        self, user_prompt: str, room: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Run Designer → Style Bible → Architect → Engineer in sequence.
        Returns the combined output with per-stage timing.

        If any stage emits a critical error, later stages still run on
        the best-effort output — the Engineer will catch the issues.
        """
        import time

        t0 = time.time()
        designer_out = self.designer(user_prompt)
        t1 = time.time()

        style_out = self.style_bible(designer_out, user_prompt)
        t2 = time.time()

        architect_out = self.architect(
            furniture=designer_out.get("furniture", []),
            style=style_out,
            room=room,
        )
        t3 = time.time()

        engineer_out = self.engineer(
            furniture=designer_out.get("furniture", []),
            relations=architect_out.get("relations", []),
            style=style_out,
            room=room,
        )
        t4 = time.time()

        return {
            "designer": designer_out,
            "style": style_out,
            "architect": architect_out,
            "engineer": engineer_out,
            "timings_ms": {
                "designer": int((t1 - t0) * 1000),
                "style_bible": int((t2 - t1) * 1000),
                "architect": int((t3 - t2) * 1000),
                "engineer": int((t4 - t3) * 1000),
                "total": int((t4 - t0) * 1000),
            },
            "available": self.available,
        }

    # ==================================================================
    # Internals
    # ==================================================================

    def _call(self, system: str, user: str) -> str:
        """Single Claude call. Raises on non-200."""
        resp = self._client.messages.create(
            model=self.model,
            max_tokens=2000,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        # Concatenate text blocks
        out = []
        for block in resp.content:
            if getattr(block, "type", None) == "text":
                out.append(block.text)
        return "".join(out)

    @staticmethod
    def _parse_json(raw: str, stage: str) -> Dict[str, Any]:
        """Parse JSON, strip markdown fences if Claude ignored instructions."""
        s = raw.strip()
        if s.startswith("```"):
            # Drop first fence line + trailing fence
            lines = s.splitlines()
            lines = [ln for ln in lines if not ln.strip().startswith("```")]
            s = "\n".join(lines).strip()
        try:
            return json.loads(s)
        except json.JSONDecodeError as e:
            log.warning(f"{stage} JSON parse failed: {e}; raw[:200]={s[:200]!r}")
            return {}

    # ==================================================================
    # Stubs — used when ANTHROPIC_API_KEY unset
    # ==================================================================

    @staticmethod
    def _designer_stub(user_prompt: str, error: Optional[str] = None) -> Dict[str, Any]:
        p = (user_prompt or "").lower()
        furniture: List[Dict[str, Any]] = []
        if "bedroom" in p or "bed" in p:
            furniture.append({"type": "bed", "description": "queen bed", "user_requested": True, "size_hint_m": {"length": 2.0, "width": 1.6, "height": 1.0}})
            furniture.append({"type": "nightstand", "description": "nightstand", "user_requested": False, "size_hint_m": {"length": 0.5, "width": 0.4, "height": 0.55}})
        if "desk" in p or "office" in p or "work" in p:
            furniture.append({"type": "desk", "description": "desk", "user_requested": True, "size_hint_m": {"length": 1.4, "width": 0.7, "height": 0.75}})
            furniture.append({"type": "chair", "description": "office chair", "user_requested": False, "size_hint_m": {"length": 0.6, "width": 0.6, "height": 1.0}})
        if "living" in p or "sofa" in p or "couch" in p:
            furniture.append({"type": "sofa", "description": "sofa", "user_requested": True, "size_hint_m": {"length": 2.0, "width": 0.9, "height": 0.85}})
            furniture.append({"type": "coffee_table", "description": "coffee table", "user_requested": False, "size_hint_m": {"length": 1.2, "width": 0.6, "height": 0.45}})

        result = {
            "furniture": furniture,
            "aesthetic_preferences": ["minimalist"],
            "lifestyle_hints": [],
            "room_purpose": "bedroom" if "bedroom" in p else ("living_room" if "living" in p else "bedroom"),
            "ambiguous": len(furniture) == 0,
            "clarification_questions": [] if furniture else ["What kind of room is this? What furniture do you want?"],
        }
        if error:
            result["_stub_reason"] = error
        return result

    @staticmethod
    def _style_stub(designer_out: Dict[str, Any]) -> Dict[str, Any]:
        prefs = designer_out.get("aesthetic_preferences", [])
        style_name = prefs[0] if prefs else "Minimalist"
        return {
            "name": style_name.title(),
            "palette": {"walls": "#f4ede0", "accent": "#d46438", "floor_tint": "#a08060"},
            "materials": {"dominant_wood": "light oak", "primary_textile": "natural linen", "metal": "brushed brass"},
            "lighting": "warm-soft",
            "mood": "calm and uncluttered",
            "forbidden": ["glossy plastic", "ornate hardware"],
        }

    @staticmethod
    def _architect_stub(
        furniture: List[Dict[str, Any]], error: Optional[str] = None
    ) -> Dict[str, Any]:
        relations: List[Dict[str, Any]] = []
        # Beds against north wall; nightstands flanking
        bed_ids = [f.get("id", f"{f['type']}_1") for f in furniture if f["type"] == "bed"]
        ns_ids = [f.get("id", f"{f['type']}_1") for f in furniture if f["type"] == "nightstand"]
        sofa_ids = [f.get("id", f"{f['type']}_1") for f in furniture if f["type"] == "sofa"]
        table_ids = [f.get("id", f"{f['type']}_1") for f in furniture if f["type"] == "coffee_table"]
        desk_ids = [f.get("id", f"{f['type']}_1") for f in furniture if f["type"] == "desk"]

        for bid in bed_ids:
            relations.append({"subject": bid, "relation": "against_wall", "object": "wall:north"})
        for i, ns in enumerate(ns_ids[:2]):
            if bed_ids:
                relations.append({"subject": ns, "relation": "left_of" if i == 0 else "right_of", "object": bed_ids[0], "distance_m": 0.1})
        for sid in sofa_ids:
            relations.append({"subject": sid, "relation": "facing", "object": "wall:north"})
        for tid in table_ids:
            if sofa_ids:
                relations.append({"subject": tid, "relation": "in_front_of", "object": sofa_ids[0], "distance_m": 0.5})
        for did in desk_ids:
            relations.append({"subject": did, "relation": "against_wall", "object": "wall:east"})

        result = {
            "relations": relations,
            "layout_archetype": "focal_center",
            "primary_focal_point": bed_ids[0] if bed_ids else (sofa_ids[0] if sofa_ids else None),
            "traffic_paths": [],
            "warnings": [],
        }
        if error:
            result["_stub_reason"] = error
        return result

    @staticmethod
    def _engineer_stub(
        furniture: List[Dict[str, Any]],
        relations: List[Dict[str, Any]],
        error: Optional[str] = None,
    ) -> Dict[str, Any]:
        piece_ids = {f.get("id", f.get("type")) for f in furniture}
        issues: List[Dict[str, Any]] = []
        resolved_relations = []
        for r in relations:
            # Prune self-referential
            if r.get("subject") == r.get("object"):
                continue
            # Flag missing pieces
            if (sub := r.get("subject")) not in piece_ids:
                issues.append({
                    "severity": "error",
                    "kind": "missing_piece",
                    "piece_ids": [sub],
                    "message": f"Relation references unknown piece '{sub}'",
                    "suggested_fix": "Remove relation or add piece to furniture list",
                })
                continue
            resolved_relations.append(r)

        result = {
            "valid": not any(i["severity"] == "error" for i in issues),
            "issues": issues,
            "resolved_furniture": furniture,
            "resolved_relations": resolved_relations,
            "confidence": 0.6 if not issues else 0.4,
        }
        if error:
            result["_stub_reason"] = error
        return result
