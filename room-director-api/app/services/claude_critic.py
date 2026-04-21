"""
Claude Vision critique service.

Wires up the /design/critique endpoint to actually call Claude Vision
on a rendered scene image and return the 5-dimension rubric.

Fallback mode (no ANTHROPIC_API_KEY): returns neutral scores.
"""

import json
import logging
import os
from typing import Any, Dict

from app.claude.prompts import CRITIC_SYSTEM_PROMPT

log = logging.getLogger(__name__)


class ClaudeCritic:
    """
    Runs the Claude Vision critique against a rendered scene.

    Usage:
        critic = ClaudeCritic()
        result = critic.critique(
            scene_summary="A modern bedroom with a queen bed...",
            image_url="https://...",
        )
    """

    def __init__(self):
        self.api_key = os.getenv("ANTHROPIC_API_KEY")
        self.model = os.getenv("CLAUDE_MODEL", "claude-opus-4-7")
        self.enabled = bool(self.api_key)

    def critique(
        self,
        scene_summary: str,
        image_url: str | None = None,
    ) -> Dict[str, Any]:
        """
        Return a critique dict matching CritiqueResponse schema.

        If image_url is provided, Claude Vision is used. If not, a
        text-only critique is performed (less accurate but still useful).
        """
        if not self.enabled:
            return self._stub_critique("ANTHROPIC_API_KEY not set")

        try:
            return self._call_claude(scene_summary, image_url)
        except Exception as e:
            log.exception("Claude critique failed")
            return self._stub_critique(f"Critique failed: {e}")

    def _call_claude(
        self,
        scene_summary: str,
        image_url: str | None,
    ) -> Dict[str, Any]:
        from anthropic import Anthropic

        client = Anthropic(api_key=self.api_key)

        # Build user message — include image if provided
        content: list = []
        if image_url:
            # Anthropic Vision wants base64 or public URL
            # For simplicity, we expect URL-accessible images
            content.append(
                {
                    "type": "image",
                    "source": {
                        "type": "url",
                        "url": image_url,
                    },
                }
            )
        content.append(
            {
                "type": "text",
                "text": f"Scene description: {scene_summary}\n\n"
                "Please critique this interior design across all 5 "
                "dimensions and return the JSON exactly as specified.",
            }
        )

        response = client.messages.create(
            model=self.model,
            max_tokens=2048,
            system=CRITIC_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": content}],
        )

        text = self._extract_text(response)
        parsed = self._parse_json(text)

        # Compute overall_grade from individual grades if not provided
        grades = [
            parsed.get("realism_and_3d_geometric_consistency", {}).get("grade", 5),
            parsed.get("functionality_and_activity_based_alignment", {}).get(
                "grade", 5
            ),
            parsed.get("layout_and_furniture", {}).get("grade", 5),
            parsed.get("color_scheme_and_material_choices", {}).get("grade", 5),
            parsed.get("overall_aesthetic_and_atmosphere", {}).get("grade", 5),
        ]
        if "overall_grade" not in parsed:
            parsed["overall_grade"] = sum(grades) / len(grades)

        parsed.setdefault("suggestions", [])
        return parsed

    @staticmethod
    def _extract_text(response: Any) -> str:
        parts = []
        for block in response.content:
            if getattr(block, "type", None) == "text":
                parts.append(block.text)
        return "\n".join(parts)

    @staticmethod
    def _parse_json(text: str) -> Dict[str, Any]:
        cleaned = text.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.replace("```json", "").replace("```", "").strip()
        return json.loads(cleaned)

    @staticmethod
    def _stub_critique(reason: str) -> Dict[str, Any]:
        neutral = {"grade": 7, "comment": f"Stub: {reason}"}
        return {
            "realism_and_3d_geometric_consistency": neutral,
            "functionality_and_activity_based_alignment": neutral,
            "layout_and_furniture": neutral,
            "color_scheme_and_material_choices": neutral,
            "overall_aesthetic_and_atmosphere": neutral,
            "overall_grade": 7.0,
            "suggestions": [],
        }
