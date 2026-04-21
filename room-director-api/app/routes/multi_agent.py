"""
Multi-agent design route — /design/multi-agent

Runs the full I-Design-style 3-stage pipeline separately:
  Designer → Style Bible → Architect → Engineer

Each stage returns its own structured output; frontends can display
per-stage progress. Use this when the user wants the "careful" path;
the existing merged /design/intent is still available for the fast path.
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter()
log = logging.getLogger(__name__)


class MultiAgentRequest(BaseModel):
    prompt: str
    room: Dict[str, Any] = Field(
        default_factory=lambda: {
            "width_m": 4.0, "depth_m": 5.0, "height_m": 2.7,
            "shape": "rectangle", "openings": [],
        }
    )


class MultiAgentResponse(BaseModel):
    designer: Dict[str, Any]
    style: Dict[str, Any]
    architect: Dict[str, Any]
    engineer: Dict[str, Any]
    timings_ms: Dict[str, int]
    available: bool


@router.post("/multi-agent", response_model=MultiAgentResponse)
async def multi_agent(body: MultiAgentRequest) -> MultiAgentResponse:
    """
    Run Designer → Style Bible → Architect → Engineer on a user prompt.

    If ANTHROPIC_API_KEY is set, this invokes 4 separate Claude calls
    (one per agent). Otherwise returns stub outputs so downstream
    pipeline stages can still proceed.
    """
    from app.services.multi_agent import MultiAgentPipeline

    pipeline = MultiAgentPipeline()
    result = pipeline.run_all(body.prompt, body.room)
    return MultiAgentResponse(**result)
