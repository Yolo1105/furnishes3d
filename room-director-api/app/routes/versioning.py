"""
Versioning routes — in-memory layout history per session.

Endpoints:
  POST /design/history/save     — snapshot current scene
  POST /design/history/undo     — move back
  POST /design/history/redo     — move forward
  GET  /design/history/list     — ordered version list
  GET  /design/history/version/{vid}  — specific version

All accept a `session_id` (frontend-generated UUID persisted in localStorage).
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from app.models.schemas import AssembledScene

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request):
    return request.app.state.versioning_bridge


class SaveVersionRequest(BaseModel):
    session_id: str
    scene: AssembledScene
    trigger: str = "user_save"
    user_feedback: Optional[str] = None
    name: Optional[str] = None


class VersionMetaResponse(BaseModel):
    available: bool
    version_id: Optional[int] = None
    timestamp: Optional[str] = None
    trigger: Optional[str] = None
    name: Optional[str] = None
    piece_count: Optional[int] = None
    can_undo: Optional[bool] = None
    can_redo: Optional[bool] = None
    error: Optional[str] = None


@router.post("/history/save", response_model=VersionMetaResponse)
async def history_save(body: SaveVersionRequest, request: Request) -> VersionMetaResponse:
    """Snapshot the scene. Records trigger + optional name for labeling."""
    bridge = _get_bridge(request)
    result = bridge.save_version(
        session_id=body.session_id,
        scene_dict=body.scene.model_dump(),
        trigger=body.trigger,
        user_feedback=body.user_feedback,
        name=body.name,
    )
    return VersionMetaResponse(**result)


class SessionRequest(BaseModel):
    session_id: str


class UndoRedoResponse(BaseModel):
    available: bool
    undone: Optional[bool] = None
    redone: Optional[bool] = None
    reason: Optional[str] = None
    version_id: Optional[int] = None
    scene: Optional[Dict[str, Any]] = None
    can_undo: Optional[bool] = None
    can_redo: Optional[bool] = None
    error: Optional[str] = None


@router.post("/history/undo", response_model=UndoRedoResponse)
async def history_undo(body: SessionRequest, request: Request) -> UndoRedoResponse:
    bridge = _get_bridge(request)
    return UndoRedoResponse(**bridge.undo(body.session_id))


@router.post("/history/redo", response_model=UndoRedoResponse)
async def history_redo(body: SessionRequest, request: Request) -> UndoRedoResponse:
    bridge = _get_bridge(request)
    return UndoRedoResponse(**bridge.redo(body.session_id))


class HistoryListResponse(BaseModel):
    available: bool
    versions: List[Dict[str, Any]]
    current_index: Optional[int] = None
    can_undo: Optional[bool] = None
    can_redo: Optional[bool] = None
    error: Optional[str] = None


@router.get("/history/list", response_model=HistoryListResponse)
async def history_list(
    request: Request, session_id: str = Query(...)
) -> HistoryListResponse:
    bridge = _get_bridge(request)
    result = bridge.history(session_id)
    return HistoryListResponse(**result)


class VersionFetchResponse(BaseModel):
    available: bool
    found: Optional[bool] = None
    version_id: Optional[int] = None
    scene: Optional[Dict[str, Any]] = None


@router.get("/history/version/{version_id}", response_model=VersionFetchResponse)
async def history_get_version(
    version_id: int, request: Request, session_id: str = Query(...)
) -> VersionFetchResponse:
    bridge = _get_bridge(request)
    result = bridge.get_version(session_id, version_id)
    return VersionFetchResponse(**result)
