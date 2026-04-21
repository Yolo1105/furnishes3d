"""
Benchmarks routes — access v2's canonical reference layouts.

Endpoints:
  GET  /design/benchmarks                    — list all
  GET  /design/benchmarks/{name}             — full spec
  GET  /design/benchmarks/{name}/scene-graph — converted to our SceneGraph
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request):
    return request.app.state.benchmarks_bridge


class BenchmarkSummary(BaseModel):
    name: str
    room_width_m: float
    room_depth_m: float
    piece_count: int
    has_doors: bool
    has_windows: bool


class BenchmarkListResponse(BaseModel):
    available: bool
    benchmarks: List[BenchmarkSummary]


@router.get("/benchmarks", response_model=BenchmarkListResponse)
async def list_benchmarks(request: Request) -> BenchmarkListResponse:
    bridge = _get_bridge(request)
    result = bridge.list_benchmarks()
    return BenchmarkListResponse(
        available=result.get("available", False),
        benchmarks=[BenchmarkSummary(**b) for b in result.get("benchmarks", [])],
    )


class BenchmarkDetailResponse(BaseModel):
    available: bool
    found: Optional[bool] = None
    benchmark: Optional[Dict[str, Any]] = None


@router.get("/benchmarks/{name}", response_model=BenchmarkDetailResponse)
async def get_benchmark(name: str, request: Request) -> BenchmarkDetailResponse:
    bridge = _get_bridge(request)
    result = bridge.get_benchmark(name)
    if not result.get("found", True):
        raise HTTPException(status_code=404, detail=f"Benchmark '{name}' not found")
    return BenchmarkDetailResponse(
        available=result.get("available", False),
        found=result.get("found"),
        benchmark=result.get("benchmark"),
    )


class BenchmarkSceneGraphResponse(BaseModel):
    available: bool
    found: Optional[bool] = None
    scene_graph: Optional[Dict[str, Any]] = None


@router.get("/benchmarks/{name}/scene-graph", response_model=BenchmarkSceneGraphResponse)
async def get_benchmark_scene_graph(
    name: str, request: Request
) -> BenchmarkSceneGraphResponse:
    """
    Convert a benchmark YAML into our SceneGraph shape.
    Frontends can pipe this directly into /design/layout for regression testing.
    """
    bridge = _get_bridge(request)
    result = bridge.to_scene_graph(name)
    if not result.get("found", True):
        raise HTTPException(status_code=404, detail=f"Benchmark '{name}' not found")
    return BenchmarkSceneGraphResponse(
        available=result.get("available", False),
        found=result.get("found"),
        scene_graph=result.get("scene_graph"),
    )
