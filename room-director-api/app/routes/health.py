"""Health check and service info endpoints."""

from fastapi import APIRouter, Request
from pydantic import BaseModel

router = APIRouter()


class HealthResponse(BaseModel):
    status: str
    version: str
    v2_available: bool
    claude_enabled: bool


@router.get("/", include_in_schema=False)
async def root():
    return {"service": "room-director-api", "docs": "/docs"}


@router.get("/health", response_model=HealthResponse)
async def health(request: Request) -> HealthResponse:
    """Readiness probe. Returns 200 even if v2 is unavailable (degraded mode)."""
    import os

    bridge = request.app.state.v2_bridge
    return HealthResponse(
        status="healthy",
        version="0.1.0",
        v2_available=bridge.v2_available,
        claude_enabled=bool(os.getenv("ANTHROPIC_API_KEY")),
    )
