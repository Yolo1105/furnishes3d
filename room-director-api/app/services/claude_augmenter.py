"""
Claude augmentation layer.

Sits between raw user input and v2's pattern-based IntentParser. Two roles:

  1. PRE-PROCESS vague input. When user says "make it feel like a ryokan but
     modern", v2's regex parser returns nothing useful. We ask Claude to
     translate that into explicit structured intent matching v2's schema
     (furniture list, aesthetic preferences, lifestyle hints, etc.).

  2. ENRICH v2's output with style bible. v2 extracts constraints but
     doesn't know your hex palette. We ask Claude to produce a concrete
     StyleBible (palette, materials, lighting, mood) aligned to the
     user's description, grounded by v2's aesthetic_profiles.yaml.

Design notes:
  * Uses a 3-agent pipeline modeled after I-Design: Designer (what pieces),
    Architect (where they go), Engineer (strict schema). But simplified to
    a single call with structured output, since Claude handles function
    calling well enough to not need three round trips.
  * All prompts are in app/claude/prompts.py so they can be versioned.
  * Falls back gracefully if ANTHROPIC_API_KEY isn't set (returns
    v2-parsed-only results).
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


class ClaudeAugmenter:
    """
    Adds Claude-powered reasoning around v2's pattern parser.

    Usage:
        augmenter = ClaudeAugmenter()
        enriched_intent = augmenter.enrich_intent(user_prompt, v2_intent)
        style_bible = augmenter.generate_style_bible(user_prompt, v2_intent)
    """

    def __init__(self):
        self.api_key = os.getenv("ANTHROPIC_API_KEY")
        self.enabled = bool(self.api_key)
        self.model = os.getenv("CLAUDE_MODEL", "claude-opus-4-7")

        if not self.enabled:
            log.warning(
                "ANTHROPIC_API_KEY not set — Claude augmentation disabled. "
                "Intent parsing will use v2 patterns only."
            )
        else:
            log.info(f"Claude augmentation enabled with model {self.model}")

    # ==================================================================
    # Main entry points
    # ==================================================================

    def enrich_intent(
        self, user_prompt: str, v2_intent: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Enrich v2's pattern-parsed intent with Claude's understanding.

        Strategy:
          - If v2 found furniture, trust it, just enrich with style context
          - If v2 found nothing (vague prompt), ask Claude to produce the
            full furniture list matching v2's schema
          - Always add aesthetic_preferences if v2 missed them
        """
        if not self.enabled:
            return v2_intent

        # If v2 already parsed substantive intent, return as-is
        if len(v2_intent.get("furniture", [])) >= 2:
            return v2_intent

        # v2 couldn't parse — use Claude to fill in
        try:
            claude_intent = self._call_designer(user_prompt, v2_intent)
            return self._merge_intents(v2_intent, claude_intent)
        except Exception as e:
            log.error(f"Claude enrichment failed: {e}")
            return v2_intent

    def generate_style_bible(
        self, user_prompt: str, v2_intent: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Produce a StyleBible from user prompt + aesthetic preferences.

        Returns a dict matching our StyleBible Pydantic model.
        """
        if not self.enabled:
            return self._default_style_bible(v2_intent)

        try:
            return self._call_style_bible(user_prompt, v2_intent)
        except Exception as e:
            log.error(f"Style bible generation failed: {e}")
            return self._default_style_bible(v2_intent)

    def run_multi_agent_pipeline(
        self,
        user_prompt: str,
        v2_intent: Dict[str, Any],
        room: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Full 3-agent pipeline: Designer → Architect → Engineer.

        Restores the original 7-stage build plan's Stage 2 commitment:
        three sequential specialized Claude calls rather than one merged
        prompt. Each agent has a focused role:

          1. Designer: prompt → furniture wish list + style direction
          2. Architect: wish list + style + room → relational scene graph
          3. Engineer: scene graph → validation flags + fixes

        Returns a unified dict:
          {
            "intent":     enriched Designer output,
            "style":      StyleBible dict,
            "relations":  [...],                  # from Architect
            "layout_archetype": str,
            "primary_focal_point": str | None,
            "traffic_paths": [...],
            "validation": {
              "issues": [...],                     # from Engineer
              "fixes": [...],
              "is_valid": bool,
            },
            "agents_used": ["designer", "architect", "engineer"],
          }

        Falls back gracefully if any stage fails — later stages are
        skipped and the partial result carries `agents_used` so callers
        know which stages ran.
        """
        agents_used: List[str] = []
        result: Dict[str, Any] = {
            "intent": v2_intent,
            "style": {},
            "relations": [],
            "layout_archetype": "focal_center",
            "primary_focal_point": None,
            "traffic_paths": [],
            "validation": {"issues": [], "fixes": [], "is_valid": True},
            "agents_used": agents_used,
        }

        if not self.enabled:
            log.info("multi-agent: Claude disabled, returning v2 intent + default style")
            result["style"] = self._default_style_bible(v2_intent)
            return result

        # === Agent 1: Designer ==========================================
        try:
            if len(v2_intent.get("furniture", [])) < 2:
                claude_intent = self._call_designer(user_prompt, v2_intent)
                enriched = self._merge_intents(v2_intent, claude_intent)
            else:
                enriched = v2_intent
            result["intent"] = enriched
            agents_used.append("designer")
        except Exception as e:
            log.error(f"multi-agent Designer failed: {e}")
            # Keep v2_intent as fallback
            result["style"] = self._default_style_bible(v2_intent)
            return result

        # === Style bible (runs parallel to designer conceptually) ========
        try:
            result["style"] = self._call_style_bible(user_prompt, result["intent"])
        except Exception as e:
            log.error(f"multi-agent StyleBible failed: {e}")
            result["style"] = self._default_style_bible(result["intent"])

        # === Agent 2: Architect ==========================================
        furniture_list = result["intent"].get("furniture", [])
        if not furniture_list:
            log.warning("multi-agent: no furniture, skipping Architect + Engineer")
            return result

        try:
            arch = self._call_architect(furniture_list, result["style"], room)
            result["relations"] = arch.get("relations", [])
            result["layout_archetype"] = arch.get("layout_archetype", "focal_center")
            result["primary_focal_point"] = arch.get("primary_focal_point")
            result["traffic_paths"] = arch.get("traffic_paths", [])
            # Architect may flag warnings (not validation errors — those come from Engineer)
            if arch.get("warnings"):
                result["validation"]["issues"].extend(arch["warnings"])
            agents_used.append("architect")
        except Exception as e:
            log.error(f"multi-agent Architect failed: {e}")
            return result

        # === Agent 3: Engineer ===========================================
        try:
            eng = self._call_engineer(
                furniture=furniture_list,
                relations=result["relations"],
                style=result["style"],
                room=room,
            )
            validation = {
                "issues": eng.get("issues", []),
                "fixes": eng.get("fixes", []),
                "is_valid": eng.get("is_valid", True),
            }
            # Merge Architect's warnings into Engineer's issues
            validation["issues"] = list(
                result["validation"]["issues"]
            ) + list(validation["issues"])
            result["validation"] = validation
            agents_used.append("engineer")
        except Exception as e:
            log.error(f"multi-agent Engineer failed: {e}")
            # Non-fatal — we have intent + style + relations already

        return result

    # ==================================================================
    # Claude API calls
    # ==================================================================

    def _call_designer(
        self, user_prompt: str, v2_intent: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Call Claude to produce furniture list + placement hints."""
        from anthropic import Anthropic

        client = Anthropic(api_key=self.api_key)
        user_msg = build_designer_user_message(user_prompt, v2_intent)

        response = client.messages.create(
            model=self.model,
            max_tokens=2048,
            system=DESIGNER_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_msg}],
        )
        text = self._extract_text(response)
        return self._parse_json_strict(text, fallback_key="furniture")

    def _call_style_bible(
        self, user_prompt: str, v2_intent: Dict[str, Any]
    ) -> Dict[str, Any]:
        """Call Claude to produce a StyleBible."""
        from anthropic import Anthropic

        client = Anthropic(api_key=self.api_key)
        user_msg = build_style_user_message(user_prompt, v2_intent)

        response = client.messages.create(
            model=self.model,
            max_tokens=1024,
            system=STYLE_BIBLE_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_msg}],
        )
        text = self._extract_text(response)
        parsed = self._parse_json_strict(text, fallback_key="name")

        # Validate structural requirements
        if "name" not in parsed:
            raise ValueError("Claude response missing 'name' field")
        return parsed

    def _call_architect(
        self,
        furniture: List[Dict[str, Any]],
        style: Dict[str, Any],
        room: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Call the Architect agent to produce a relational scene graph."""
        from anthropic import Anthropic

        client = Anthropic(api_key=self.api_key)
        user_msg = build_architect_user_message(furniture, style, room)

        response = client.messages.create(
            model=self.model,
            max_tokens=2048,
            system=ARCHITECT_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_msg}],
        )
        text = self._extract_text(response)
        parsed = self._parse_json_strict(text, fallback_key="relations")
        # Make sure required fields exist
        parsed.setdefault("relations", [])
        parsed.setdefault("layout_archetype", "focal_center")
        parsed.setdefault("traffic_paths", [])
        parsed.setdefault("warnings", [])
        return parsed

    def _call_engineer(
        self,
        furniture: List[Dict[str, Any]],
        relations: List[Dict[str, Any]],
        style: Dict[str, Any],
        room: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Call the Engineer agent to validate the scene graph."""
        from anthropic import Anthropic

        client = Anthropic(api_key=self.api_key)
        user_msg = build_engineer_user_message(furniture, relations, style, room)

        response = client.messages.create(
            model=self.model,
            max_tokens=1536,
            system=ENGINEER_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": user_msg}],
        )
        text = self._extract_text(response)
        parsed = self._parse_json_strict(text, fallback_key="issues")
        parsed.setdefault("issues", [])
        parsed.setdefault("fixes", [])
        parsed.setdefault("is_valid", len(parsed.get("issues", [])) == 0)
        return parsed

    # ==================================================================
    # Helpers
    # ==================================================================

    @staticmethod
    def _extract_text(response: Any) -> str:
        """Pull all text blocks from Claude response and concatenate."""
        parts = []
        for block in response.content:
            if getattr(block, "type", None) == "text":
                parts.append(block.text)
        return "\n".join(parts)

    @staticmethod
    def _parse_json_strict(text: str, fallback_key: str) -> Dict[str, Any]:
        """
        Parse JSON from Claude. Handles markdown fences defensively even
        though prompts instruct otherwise.
        """
        cleaned = text.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.replace("```json", "").replace("```", "").strip()

        try:
            data = json.loads(cleaned)
            if not isinstance(data, dict):
                raise ValueError(f"Expected dict, got {type(data)}")
            return data
        except (json.JSONDecodeError, ValueError) as e:
            log.error(f"Claude returned invalid JSON: {cleaned[:200]}")
            raise

    @staticmethod
    def _merge_intents(
        v2_intent: Dict[str, Any], claude_intent: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Combine v2 + Claude intents. Claude wins on furniture list when
        v2 was empty; v2 wins on constraints since its regex parser is
        more reliable there.
        """
        merged = dict(v2_intent)
        if not merged.get("furniture"):
            merged["furniture"] = claude_intent.get("furniture", [])
        # Aesthetic preferences: union
        merged_aesthetic = set(merged.get("aesthetic_preferences", []))
        merged_aesthetic.update(claude_intent.get("aesthetic_preferences", []))
        merged["aesthetic_preferences"] = list(merged_aesthetic)
        return merged

    @staticmethod
    def _default_style_bible(v2_intent: Dict[str, Any]) -> Dict[str, Any]:
        """Safe fallback StyleBible when Claude is disabled or fails."""
        aesthetics = v2_intent.get("aesthetic_preferences", [])
        name = aesthetics[0] if aesthetics else "modern"

        return {
            "name": name,
            "palette": {
                "walls": "#f2ede4",
                "floor_tint": "#c4a57b",
                "accent": "#d46438",
            },
            "materials": {
                "dominant_wood": "oak",
                "primary_textile": "linen",
                "metal": "brushed steel",
            },
            "lighting": "warm-soft",
            "mood": "balanced, welcoming",
            "forbidden": [],
            "aesthetic_profile_ref": name,
        }
