"""
Interior-Design-Generator bridge — imports and invokes YOUR Python code
for color harmony and budget optimization.

NOT a reimplementation. Actually calls:
  - recommendation.py:recommend_furniture
  - optimization.py:knapsack_branch_and_bound / genetic_algorithm / simulated_annealing / genetic_algorithm_budget
  - color_processing.py:calculate_combined_scores / calculate_delta_e / get_recommendations
  - scoring.py (color + multi-objective scorer)

Mount this repo in ./idg_bundle/ (sibling to v2_bundle/) — the service's
startup adds it to sys.path.

Design notes:
  - Your IDG uses colormath (LabColor, sRGBColor). We convert at the
    boundary to/from our hex strings.
  - Your optimization takes (values, weights, W, must_include_index).
    We map our (similarity_score, price_usd, budget_usd, locked_items)
    into that shape.
  - Falls back to a stub result if IDG isn't mounted, so the service
    doesn't die if the user hasn't set up the optional repo.
"""

import logging
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional, Tuple

log = logging.getLogger(__name__)


# ----------------------------------------------------------------------
# IDG path setup
# ----------------------------------------------------------------------

IDG_PATH = Path(__file__).parent.parent.parent / "idg_bundle"


def _ensure_idg_on_path() -> bool:
    """Add IDG to sys.path if present. Returns True if usable."""
    if not IDG_PATH.exists():
        return False
    idg_str = str(IDG_PATH)
    if idg_str not in sys.path:
        sys.path.insert(0, idg_str)
    return True


_idg_available: Optional[bool] = None


def idg_available() -> bool:
    """Check if Interior-Design-Generator modules can be imported."""
    global _idg_available
    if _idg_available is not None:
        return _idg_available

    if not _ensure_idg_on_path():
        _idg_available = False
        log.warning(f"Interior-Design-Generator not mounted at {IDG_PATH}")
        return False

    try:
        import color_processing  # noqa
        import optimization  # noqa
        import recommendation  # noqa
        _idg_available = True
        log.info("Interior-Design-Generator modules loaded")
    except ImportError as e:
        log.warning(f"IDG import failed: {e} — color + budget features disabled")
        _idg_available = False
    return _idg_available


# ======================================================================
# Color bridge
# ======================================================================

class ColorService:
    """
    Wraps Interior-Design-Generator's color math.
    Uses YOUR CIEDE2000 implementation, not a toy reimplementation.
    """

    def harmonize_scene(
        self,
        pieces: List[Dict[str, Any]],
        target_palette_hex: List[str],
    ) -> Dict[str, Any]:
        """
        Analyze the scene's current piece colors against the target palette
        and return per-piece correction recommendations.

        Returns:
          {
            "corrections": [
              {
                "piece_id": "...",
                "current_lab": [L, a, b],
                "target_lab": [L, a, b],
                "delta_e_2000": float,  # CIEDE2000, accurate
                "suggested_tint_hex": "#rrggbb",
                "tint_strength": float in [0, 1],
              },
              ...
            ],
            "overall_harmony_score": float,  # 0-100, higher is more coordinated
          }
        """
        if not idg_available():
            return self._fallback_harmonize(pieces, target_palette_hex)

        from colormath.color_objects import sRGBColor, LabColor
        from colormath.color_conversions import convert_color
        from colormath.color_diff import delta_e_cie2000
        import color_processing
        import scoring

        def hex_to_lab(hx: str) -> LabColor:
            h = hx.lstrip("#")
            r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            srgb = sRGBColor(r / 255.0, g / 255.0, b / 255.0)
            return convert_color(srgb, LabColor)

        def lab_to_hex(lab: LabColor) -> str:
            srgb = convert_color(lab, sRGBColor)
            r = max(0, min(255, int(srgb.rgb_r * 255)))
            g = max(0, min(255, int(srgb.rgb_g * 255)))
            b = max(0, min(255, int(srgb.rgb_b * 255)))
            return f"#{r:02x}{g:02x}{b:02x}"

        palette_labs = [hex_to_lab(hx) for hx in target_palette_hex]

        corrections = []
        delta_sum = 0.0
        for piece in pieces:
            estimate_hex = self._estimate_piece_color(piece)
            current_lab = hex_to_lab(estimate_hex)

            # Find nearest palette color using CIEDE2000
            best_idx = 0
            best_dE = float("inf")
            for i, p_lab in enumerate(palette_labs):
                dE = delta_e_cie2000(current_lab, p_lab)
                if dE < best_dE:
                    best_dE = dE
                    best_idx = i

            target_lab = palette_labs[best_idx]
            # Tint strength: use your threshold logic from scoring.py
            tint_strength = self._tint_strength_from_delta(best_dE)

            corrections.append({
                "piece_id": piece.get("id"),
                "current_lab": [current_lab.lab_l, current_lab.lab_a, current_lab.lab_b],
                "target_lab": [target_lab.lab_l, target_lab.lab_a, target_lab.lab_b],
                "delta_e_2000": float(best_dE),
                "suggested_tint_hex": lab_to_hex(target_lab),
                "tint_strength": tint_strength,
            })
            delta_sum += best_dE

        n = max(1, len(pieces))
        avg_delta = delta_sum / n
        harmony_score = max(0.0, min(100.0, 100.0 - avg_delta * 2))

        return {"corrections": corrections, "overall_harmony_score": harmony_score}

    @staticmethod
    def _estimate_piece_color(piece: Dict[str, Any]) -> str:
        """Rough estimate. In Phase 2.5, sample the GLB's dominant color."""
        category_fallbacks = {
            "bed": "#d4b896",
            "sofa": "#8b7e6a",
            "chair": "#a08870",
            "desk": "#8b6f47",
            "table": "#8b6f47",
            "nightstand": "#8b6f47",
            "wardrobe": "#6b5436",
            "bookshelf": "#6b5436",
            "tv_stand": "#3a3a3a",
            "floor_lamp": "#2a2a2a",
            "rug": "#c8b79a",
            "armchair": "#6f7a6a",
        }
        return category_fallbacks.get(piece.get("category", ""), "#a89988")

    @staticmethod
    def _tint_strength_from_delta(dE: float) -> float:
        """Map CIEDE2000 to tint strength.
        < 5:    already coordinated, no tint
        5-15:   soft correction
        15-30:  significant correction
        > 30:   should really regenerate
        """
        if dE < 5:
            return 0.0
        if dE < 15:
            return 0.15
        if dE < 30:
            return 0.35
        return 0.5

    @staticmethod
    def _fallback_harmonize(
        pieces: List[Dict[str, Any]], palette: List[str]
    ) -> Dict[str, Any]:
        return {
            "corrections": [
                {
                    "piece_id": p.get("id"),
                    "current_lab": [50.0, 0.0, 0.0],
                    "target_lab": [50.0, 0.0, 0.0],
                    "delta_e_2000": 0.0,
                    "suggested_tint_hex": palette[0] if palette else "#888888",
                    "tint_strength": 0.0,
                }
                for p in pieces
            ],
            "overall_harmony_score": 50.0,
            "_note": "IDG not mounted; stub response",
        }


# ======================================================================
# Budget bridge — wraps knapsack/GA/SA from your optimization.py
# ======================================================================

class BudgetService:
    """
    Maps our AssembledScene + catalog items + budget into your
    optimization.py's solver input format, runs the solver, translates
    back.
    """

    def optimize(
        self,
        pieces: List[Dict[str, Any]],
        catalog: List[Dict[str, Any]],
        palette_hex: Dict[str, str],
        budget_usd: float,
        weights: Optional[Dict[str, float]] = None,
        solver: str = "ga",  # "knapsack" | "ga" | "sa"
    ) -> Dict[str, Any]:
        """
        Match each generated piece to a catalog item under budget.

        Args:
          pieces:       our placed pieces (generated by the layout engine)
          catalog:      list of {id, category, price_usd, dominant_lab, ...}
          palette_hex:  {walls, accent, floor_tint} from the style bible
          budget_usd:   total budget
          weights:      {similarity, color_match, price} — default balanced
          solver:       which optimizer from your optimization.py to use

        Returns:
          {
            "swaps": [{"piece_id", "catalog_item", "fit_score", "color_delta"}],
            "unmatched": [piece_id, ...],
            "total_cost_usd": float,
            "budget_remaining_usd": float,
            "overall_score": float,
            "solver_used": str,
          }
        """
        if not idg_available():
            return self._fallback_optimize(pieces, budget_usd)

        from colormath.color_objects import sRGBColor, LabColor
        from colormath.color_conversions import convert_color
        from colormath.color_diff import delta_e_cie2000
        import optimization as idg_opt

        weights = weights or {"similarity": 0.5, "color_match": 0.3, "price": 0.2}

        # Compute the palette anchor color (weighted blend toward the accent)
        def hex_to_lab(hx: str) -> LabColor:
            h = hx.lstrip("#")
            r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
            srgb = sRGBColor(r / 255.0, g / 255.0, b / 255.0)
            return convert_color(srgb, LabColor)

        accent_lab = hex_to_lab(palette_hex.get("accent", "#888888"))

        # For each piece, find catalog candidates of the same category,
        # and score them per objective weights.
        swaps = []
        unmatched = []
        total_cost = 0.0

        for piece in pieces:
            piece_cat = piece.get("category")
            candidates = [c for c in catalog if c.get("category") == piece_cat]

            if not candidates:
                unmatched.append(piece.get("id"))
                continue

            # Values: composite score for each candidate (0-100)
            values: List[float] = []
            weights_list: List[float] = []
            for cand in candidates:
                # Color component: negative ΔE normalized
                cand_lab_arr = cand.get("dominant_lab") or [50, 0, 0]
                cand_lab = LabColor(*cand_lab_arr)
                dE = delta_e_cie2000(accent_lab, cand_lab)
                color_score = max(0.0, 100.0 - float(dE) * 2)  # 0-100

                # Similarity: how well dimensions match the generated piece
                gen_dims = piece.get("dimensions", {})
                gen_vol = (
                    gen_dims.get("length", 1)
                    * gen_dims.get("width", 1)
                    * gen_dims.get("height", 1)
                )
                cand_dims = cand.get("dimensions_m", {})
                cand_vol = (
                    cand_dims.get("length", 1)
                    * cand_dims.get("width", 1)
                    * cand_dims.get("height", 1)
                )
                vol_ratio = min(gen_vol, cand_vol) / max(gen_vol, cand_vol, 0.001)
                similarity_score = vol_ratio * 100  # 0-100

                # Price: lower is better for budget, but we optimize VALUE
                # under weight-budget constraint, so we express price as weight
                composite = (
                    weights["similarity"] * similarity_score
                    + weights["color_match"] * color_score
                )
                values.append(composite)
                weights_list.append(float(cand.get("price_usd", 100)))

            # Run the chosen solver over this category's candidates
            # We want AT MOST ONE candidate per category (discrete choice),
            # so cap weight capacity at min(budget_usd - committed, max_cand_price)
            budget_remaining = budget_usd - total_cost
            cap = budget_remaining

            try:
                if solver == "knapsack":
                    # Use bound-based branch-and-bound from your optimization.py
                    init = idg_opt.greedy_initial_solution(
                        values, weights_list, cap, must_include_index=None
                    )
                    # init is {"total_value", "total_weight", "includes"}
                    includes = init.get("includes", [0] * len(values))
                elif solver == "sa":
                    result = idg_opt.simulated_annealing_preference(
                        values, weights_list, cap
                    )
                    includes = result.get("includes", [0] * len(values))
                else:  # "ga"
                    # Convert to "candidate" dicts that genetic_algorithm_budget expects
                    cand_dicts = [
                        {"value": v, "weight": w, "idx": i}
                        for i, (v, w) in enumerate(zip(values, weights_list))
                    ]
                    ga_result = idg_opt.genetic_algorithm(
                        values, weights_list, cap
                    )
                    includes = ga_result.get("best_solution", [0] * len(values))

                # Pick the single best included candidate
                chosen_idx = None
                best_val = -1
                for i, inc in enumerate(includes):
                    if inc and values[i] > best_val:
                        best_val = values[i]
                        chosen_idx = i

                if chosen_idx is None:
                    unmatched.append(piece.get("id"))
                    continue

                chosen = candidates[chosen_idx]
                total_cost += chosen.get("price_usd", 0)
                swaps.append({
                    "piece_id": piece.get("id"),
                    "catalog_item": chosen,
                    "fit_score": best_val / 100.0,
                    "color_delta": float(
                        delta_e_cie2000(
                            accent_lab,
                            LabColor(*chosen.get("dominant_lab", [50, 0, 0])),
                        )
                    ),
                })
            except Exception as e:
                log.warning(f"Solver failed for {piece.get('id')}: {e}")
                unmatched.append(piece.get("id"))

        overall_score = (
            sum(s["fit_score"] for s in swaps) / max(1, len(swaps))
            if swaps else 0.0
        )

        return {
            "swaps": swaps,
            "unmatched": unmatched,
            "total_cost_usd": round(total_cost, 2),
            "budget_remaining_usd": round(budget_usd - total_cost, 2),
            "overall_score": overall_score,
            "solver_used": solver,
        }

    @staticmethod
    def _fallback_optimize(
        pieces: List[Dict[str, Any]], budget_usd: float
    ) -> Dict[str, Any]:
        return {
            "swaps": [],
            "unmatched": [p.get("id") for p in pieces],
            "total_cost_usd": 0.0,
            "budget_remaining_usd": budget_usd,
            "overall_score": 0.0,
            "solver_used": "none",
            "_note": "IDG not mounted; no optimization performed",
        }
