"""
Budget routes — /design/budget/*

Three endpoints:
  POST /design/budget/catalog    — filter the 10,500-row catalog
  POST /design/budget/knapsack   — optimal basket under budget (greedy + B&B)
  POST /design/budget/hybrid     — SA refinement over knapsack

Mounted at /design/budget via the include_router call in main.py.
"""

import logging
from fastapi import APIRouter, HTTPException, Request

from app.models.schemas import (
    BudgetCatalogRequest,
    BudgetCatalogResponse,
    BudgetCatalogItem,
    BudgetCategoryStats,
    BudgetKnapsackRequest,
    BudgetKnapsackResponse,
    BudgetBasketItem,
    BudgetHybridRequest,
    BudgetHybridResponse,
)
from app.services.budget_bridge import BudgetBridge

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request) -> BudgetBridge:
    bridge: BudgetBridge = request.app.state.budget_bridge
    if not bridge.available:
        raise HTTPException(
            status_code=503,
            detail=(
                "Budget catalog unavailable. "
                "Is budget_bundle/furniture_catalog.csv mounted?"
            ),
        )
    return bridge


@router.post("/catalog", response_model=BudgetCatalogResponse)
async def budget_catalog(
    request: Request, body: BudgetCatalogRequest
) -> BudgetCatalogResponse:
    """Filter the catalog + get per-category summary statistics."""
    bridge = _get_bridge(request)

    items_raw = bridge.list_catalog(
        style=body.style,
        categories=body.categories,
        min_price=body.min_price,
        max_price=body.max_price,
        limit=body.limit,
        sort=body.sort,
    )
    stats_raw = bridge.aggregate_by_category(
        style=body.style,
        histogram_bins=body.histogram_bins,
    )

    return BudgetCatalogResponse(
        items=[BudgetCatalogItem(**it) for it in items_raw],
        stats_by_category={
            cat: BudgetCategoryStats(**stats) for cat, stats in stats_raw.items()
        },
        available_styles=bridge.styles,
        available_categories=bridge.categories,
    )


@router.post("/knapsack", response_model=BudgetKnapsackResponse)
async def budget_knapsack(
    request: Request, body: BudgetKnapsackRequest
) -> BudgetKnapsackResponse:
    """Greedy+knapsack selection with reserved required-category slots."""
    bridge = _get_bridge(request)
    result = bridge.knapsack(
        budget=body.budget,
        style=body.style,
        required_categories=body.required_categories,
        max_items_per_category=body.max_items_per_category,
        random_seed=body.random_seed,
    )
    return BudgetKnapsackResponse(
        basket=[BudgetBasketItem(**b) for b in result["basket"]],
        total=result["total"],
        budget=result["budget"],
        remaining=result["remaining"],
        status=result["status"],
        missing_categories=result["missing_categories"],
        notes=result["notes"],
    )


@router.post("/hybrid", response_model=BudgetHybridResponse)
async def budget_hybrid(
    request: Request, body: BudgetHybridRequest
) -> BudgetHybridResponse:
    """Simulated annealing over the knapsack seed."""
    bridge = _get_bridge(request)
    result = bridge.hybrid(
        budget=body.budget,
        style=body.style,
        required_categories=body.required_categories,
        iterations=body.iterations,
        random_seed=body.random_seed,
    )
    return BudgetHybridResponse(
        basket=[BudgetBasketItem(**b) for b in result["basket"]],
        total=result["total"],
        budget=result["budget"],
        remaining=result["remaining"],
        status=result["status"],
        missing_categories=result["missing_categories"],
        notes=result["notes"],
    )
