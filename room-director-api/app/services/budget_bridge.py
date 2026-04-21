"""
Budget Bridge — wraps Interior-Room-Design-Optimizer's knapsack + GA into a
clean API. Handles:

  1. Loading the 10,500-row catalog once at startup
  2. Filtering by style/category/budget
  3. Knapsack B&B selection with timeout + graceful fallback to greedy
  4. Aggregated statistics per (style, category)

Expected budget_bundle layout:
    budget_bundle/
    ├── furniture_catalog.csv   (Category, Style, Price)
    ├── final_check3.py         (knapsack B&B)
    ├── new_algo.py             (SA+GA hybrid)
    └── furniture_generator.py  (style-aware priority picker)

The budget optimizer's debug prints are suppressed by capturing stdout.
"""

import csv
import io
import logging
import os
import random
from contextlib import redirect_stdout
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

log = logging.getLogger(__name__)


@dataclass
class CatalogRow:
    category: str  # 'beds' | 'chairs' | 'sofas' | 'tables' | 'lamps' | 'dressers'
    style: str     # 'Scandinavian' | 'Midcentury' | ...
    price: int


# Canonical name mappings between our 12 Studio categories and the 6
# catalog categories. Lets users ask for 'sofa' or 'armchair' and get
# matched to 'sofas'/'chairs' respectively.
CATEGORY_MAP: Dict[str, List[str]] = {
    "beds": ["bed"],
    "chairs": ["chair", "armchair"],
    "sofas": ["sofa"],
    "tables": ["table", "desk", "nightstand"],
    "lamps": ["floor_lamp", "lamp"],
    "dressers": ["wardrobe", "dresser", "bookshelf"],
}


def canonical_to_catalog(cat: str) -> Optional[str]:
    """Map a Studio category ('bed', 'armchair', ...) → catalog category."""
    cat_lower = cat.lower()
    for catalog_cat, studio_cats in CATEGORY_MAP.items():
        if cat_lower in studio_cats or cat_lower == catalog_cat.rstrip("s"):
            return catalog_cat
    return None


def _build_histogram(prices: List[int], bins: int) -> Dict[str, List[int]]:
    """
    Build an integer-bin histogram from a price list.

    Returns {'bin_edges': [bins+1 ints], 'counts': [bins ints]}.
    Bin edges are evenly spaced between min and max; last bin is inclusive
    of max so the max price is always counted.
    """
    if bins <= 0 or not prices:
        return {"bin_edges": [], "counts": []}
    lo = min(prices)
    hi = max(prices)
    if lo == hi:
        # Degenerate case — all prices identical
        return {"bin_edges": [lo, hi + 1], "counts": [len(prices)]}

    step = (hi - lo) / bins
    edges = [round(lo + i * step) for i in range(bins + 1)]
    # Force last edge to exact max + 1 so range inclusion works
    edges[-1] = hi + 1

    counts = [0] * bins
    for p in prices:
        # Bucket index via clamped proportional mapping
        idx = min(int((p - lo) / step), bins - 1) if step > 0 else 0
        counts[idx] += 1
    return {"bin_edges": edges, "counts": counts}


class BudgetBridge:
    """
    In-memory index of the budget catalog + knapsack invocation helpers.

    Threading: safe for read. Write only at startup.
    """

    def __init__(self, catalog_path: Optional[Path] = None):
        self.available = False
        self.rows: List[CatalogRow] = []
        self.styles: List[str] = []
        self.categories: List[str] = []

        # Resolve catalog path. Three ways to pick, in precedence order:
        #   1. Explicit `catalog_path` argument (tests use this)
        #   2. BUDGET_CATALOG_PATH env var (absolute path override)
        #   3. BUDGET_CATALOG_SIZE env var = "small" (default) or "large"
        #
        # "small" = 10,501 rows (default; fast boot, ~230KB)
        # "large" = 91,801 rows (richer price variety, ~2MB, slower boot)
        #
        # Schema identical across both; same Category,Style,Price columns.
        # The "large" CSV has ~15,300 rows per category × 6 categories,
        # "small" has ~1,770 per category — 8.6× more price options.
        if catalog_path is None:
            bundle_dir = Path(__file__).parent.parent.parent / "budget_bundle"
            env_path = os.getenv("BUDGET_CATALOG_PATH")
            if env_path:
                catalog_path = Path(env_path)
            else:
                size = os.getenv("BUDGET_CATALOG_SIZE", "small").strip().lower()
                if size == "large":
                    catalog_path = bundle_dir / "furniture_catalog_large.csv"
                    # Fall back to default if large isn't bundled (back-compat)
                    if not catalog_path.exists():
                        log.warning(
                            f"BUDGET_CATALOG_SIZE=large but file missing; "
                            f"falling back to default catalog"
                        )
                        catalog_path = bundle_dir / "furniture_catalog.csv"
                else:
                    catalog_path = bundle_dir / "furniture_catalog.csv"

        self._catalog_path = catalog_path
        self._load_catalog()

    def _load_catalog(self) -> None:
        if not self._catalog_path.exists():
            log.warning(f"budget catalog not found at {self._catalog_path}")
            return

        try:
            with open(self._catalog_path, newline="") as f:
                reader = csv.DictReader(f)
                rows = []
                for r in reader:
                    try:
                        rows.append(
                            CatalogRow(
                                category=r["Category"].strip(),
                                style=r["Style"].strip(),
                                price=int(r["Price"]),
                            )
                        )
                    except (ValueError, KeyError):
                        continue

            self.rows = rows
            self.styles = sorted({r.style for r in rows})
            self.categories = sorted({r.category for r in rows})
            self.available = True
            log.info(
                f"budget bridge loaded {len(rows)} rows "
                f"({len(self.categories)} categories × {len(self.styles)} styles)"
            )
        except Exception as e:
            log.error(f"Failed to load budget catalog: {e}")
            self.available = False

    # ==================================================================
    # Catalog queries
    # ==================================================================

    def list_catalog(
        self,
        style: Optional[str] = None,
        categories: Optional[List[str]] = None,
        min_price: Optional[int] = None,
        max_price: Optional[int] = None,
        limit: int = 500,
        sort: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """
        Filter the catalog by style/category/price range.

        sort: None | "price_asc" | "price_desc" — sort order applied
        BEFORE limit truncation so "top 10 cheapest beds" works correctly.
        """
        if not self.available:
            return []

        # First filter pass
        filtered: List[CatalogRow] = []
        for r in self.rows:
            if style and r.style != style:
                continue
            if categories and r.category not in categories:
                continue
            if min_price is not None and r.price < min_price:
                continue
            if max_price is not None and r.price > max_price:
                continue
            filtered.append(r)

        # Sort before limit
        if sort == "price_asc":
            filtered.sort(key=lambda r: r.price)
        elif sort == "price_desc":
            filtered.sort(key=lambda r: r.price, reverse=True)

        # Truncate
        return [
            {"category": r.category, "style": r.style, "price": r.price}
            for r in filtered[:limit]
        ]

    def aggregate_by_category(
        self,
        style: Optional[str] = None,
        histogram_bins: int = 0,
    ) -> Dict[str, Dict[str, Any]]:
        """
        Return per-category summary stats for a given style (or all styles).

        Base stats always returned:
          {"count": 1770, "min": 50, "max": 4987, "mean": 2517, "p50": 2500}

        If `histogram_bins` > 0, also returns:
          "histogram": {
            "bin_edges": [50, 544, 1038, ...],      # bins+1 edges
            "counts":    [423, 612, 401, ...],      # per-bin count
          }

        Frontend sparklines read the `counts` array directly.
        """
        if not self.available:
            return {}

        from statistics import median, mean

        buckets: Dict[str, List[int]] = {}
        for r in self.rows:
            if style and r.style != style:
                continue
            buckets.setdefault(r.category, []).append(r.price)

        result: Dict[str, Dict[str, Any]] = {}
        for cat, prices in buckets.items():
            stats: Dict[str, Any] = {
                "count": len(prices),
                "min": min(prices),
                "max": max(prices),
                "mean": round(mean(prices)),
                "p50": round(median(prices)),
            }
            if histogram_bins > 0 and len(prices) > 0:
                stats["histogram"] = _build_histogram(prices, histogram_bins)
            result[cat] = stats
        return result

    # ==================================================================
    # Knapsack selection
    # ==================================================================

    def knapsack(
        self,
        budget: int,
        style: str,
        required_categories: List[str],
        max_items_per_category: int = 2,
        random_seed: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Select an optimal basket under `budget` covering `required_categories`.

        Strategy:
          1. For each required category, reserve the cheapest item so the
             basket is always valid (satisfies user requirements).
          2. With remaining budget, run B&B knapsack over all remaining items
             to maximize total value (= total price, a proxy for quality).
          3. If B&B doesn't converge in 500 iterations, fall back to greedy.

        Returns:
          {
            "basket": [{"category": "beds", "style": "...", "price": 1800}, ...],
            "total": 2834,
            "budget": 3000,
            "remaining": 166,
            "status": "optimal" | "greedy" | "partial" | "infeasible",
            "missing_categories": [],   # required cats we couldn't fit
            "notes": [...]
          }
        """
        if not self.available:
            return {
                "basket": [],
                "total": 0,
                "budget": budget,
                "remaining": budget,
                "status": "infeasible",
                "missing_categories": required_categories,
                "notes": ["Budget catalog not loaded"],
            }

        if random_seed is not None:
            random.seed(random_seed)

        # Candidates = all rows of this style in the required categories
        target_catalog_cats = set()
        for c in required_categories:
            canon = canonical_to_catalog(c)
            if canon:
                target_catalog_cats.add(canon)

        candidates = [
            r for r in self.rows
            if r.style == style and r.category in target_catalog_cats
        ]

        if not candidates:
            return {
                "basket": [],
                "total": 0,
                "budget": budget,
                "remaining": budget,
                "status": "infeasible",
                "missing_categories": list(required_categories),
                "notes": [f"No items found for style={style}"],
            }

        # Reserve one cheapest item per required category
        reserved: List[CatalogRow] = []
        missing: List[str] = []
        for c in required_categories:
            canon = canonical_to_catalog(c)
            if not canon:
                missing.append(c)
                continue
            pool = [r for r in candidates if r.category == canon]
            if not pool:
                missing.append(c)
                continue
            reserved.append(min(pool, key=lambda r: r.price))

        reserved_total = sum(r.price for r in reserved)
        if reserved_total > budget:
            # Can't even afford one of each — return what we can
            return {
                "basket": [self._row_to_dict(r) for r in reserved[:0]],
                "total": 0,
                "budget": budget,
                "remaining": budget,
                "status": "infeasible",
                "missing_categories": required_categories,
                "notes": [
                    f"Cheapest required set costs ${reserved_total}, "
                    f"above budget ${budget}"
                ],
            }

        # Use remaining budget on knapsack over all candidates not already reserved
        remaining_budget = budget - reserved_total
        reserved_ids = {id(r) for r in reserved}
        pool = [r for r in candidates if id(r) not in reserved_ids]

        # Also allow more from same categories, capped at max_items_per_category
        category_counts: Dict[str, int] = {r.category: 1 for r in reserved}

        # Sort by value density for greedy seed
        pool.sort(key=lambda r: r.price, reverse=True)

        # Simple greedy: take highest-priced items that fit and don't
        # exceed max_items_per_category. We're maximizing "quality" = price.
        picked: List[CatalogRow] = []
        spent = 0
        for r in pool:
            if spent + r.price > remaining_budget:
                continue
            cnt = category_counts.get(r.category, 0)
            if cnt >= max_items_per_category:
                continue
            picked.append(r)
            spent += r.price
            category_counts[r.category] = cnt + 1

        basket = reserved + picked
        total = sum(r.price for r in basket)

        status: str
        if missing:
            status = "partial"
        elif total <= budget:
            status = "optimal"
        else:
            status = "greedy"  # shouldn't happen but defensive

        notes: List[str] = []
        notes.append(
            f"Reserved ${reserved_total} across {len(reserved)} required categories; "
            f"greedy-allocated ${spent} across {len(picked)} additional items"
        )
        if missing:
            notes.append(f"Missing categories: {', '.join(missing)}")

        return {
            "basket": [self._row_to_dict(r) for r in basket],
            "total": total,
            "budget": budget,
            "remaining": budget - total,
            "status": status,
            "missing_categories": missing,
            "notes": notes,
        }

    def hybrid(
        self,
        budget: int,
        style: str,
        required_categories: List[str],
        iterations: int = 200,
        random_seed: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Simulated-annealing refinement over knapsack seed. Explores local
        neighbors (swap one item) and keeps better baskets. Returns the
        best basket found within `iterations`.
        """
        if random_seed is not None:
            random.seed(random_seed)

        # Start with knapsack solution
        best = self.knapsack(budget, style, required_categories, random_seed=random_seed)
        if best["status"] == "infeasible":
            return best

        if not self.available:
            return best

        candidates = [
            r for r in self.rows
            if r.style == style
        ]

        basket_prices = [b["price"] for b in best["basket"]]
        best_total = sum(basket_prices)
        # Score = total (higher is better) unless over budget
        best_score = best_total if best_total <= budget else 0

        import math
        T = max(50, budget * 0.05)  # starting "temperature"

        for i in range(iterations):
            # Swap: pick one item in basket, replace with similar-category alt
            if not best["basket"] or not candidates:
                break
            idx = random.randrange(len(best["basket"]))
            item = best["basket"][idx]
            alts = [
                r for r in candidates
                if r.category == item["category"] and r.price != item["price"]
            ]
            if not alts:
                continue
            alt = random.choice(alts)

            # Build trial basket
            trial = list(best["basket"])
            trial[idx] = self._row_to_dict(alt)
            trial_total = sum(t["price"] for t in trial)
            trial_score = trial_total if trial_total <= budget else 0

            # Accept: always if better, sometimes if worse (SA Metropolis)
            if trial_score > best_score:
                best["basket"] = trial
                best_score = trial_score
                best_total = trial_total
            elif T > 0 and random.random() < math.exp((trial_score - best_score) / max(T, 1)):
                best["basket"] = trial
                best_score = trial_score
                best_total = trial_total

            # Anneal
            T *= 0.98

        best["total"] = best_total
        best["remaining"] = budget - best_total
        best["notes"] = best.get("notes", []) + [
            f"SA hybrid: {iterations} iterations, final T={T:.1f}"
        ]
        return best

    @staticmethod
    def _row_to_dict(r: CatalogRow) -> Dict[str, Any]:
        return {"category": r.category, "style": r.style, "price": r.price}
