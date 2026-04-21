/**
 * useBudget — Budget-tab state + actions.
 *
 * Owns:
 *   - Budget slider value
 *   - Selected style (from BUDGET_STYLES)
 *   - Required categories (multi-select)
 *   - Solver choice (knapsack | hybrid)
 *   - Current basket + stats
 *
 * Actions:
 *   - loadCatalogStats(style): fetch aggregate stats for a style
 *   - runSolve():             fetch a basket under current budget
 *   - sendToArrange():        stage basket picks into Arrange tab (via caller)
 */

"use client";

import { useCallback, useState } from "react";
import type {
  BudgetBasket,
  BudgetCatalog,
  BudgetCategoryStats,
  BudgetStyle,
} from "@/lib/studio/studio-types";

export type SolverChoice = "knapsack" | "hybrid";

export function useBudget() {
  const [budget, setBudget] = useState<number>(3000);
  const [style, setStyle] = useState<BudgetStyle>("Scandinavian");
  const [requiredCats, setRequiredCats] = useState<string[]>([
    "bed",
    "chair",
    "table",
  ]);
  const [solver, setSolver] = useState<SolverChoice>("knapsack");
  const [iterations, setIterations] = useState<number>(200);

  const [sort, setSort] = useState<"none" | "price_asc" | "price_desc">("none");

  const [catalog, setCatalog] = useState<BudgetCatalog | null>(null);
  const [basket, setBasket] = useState<BudgetBasket | null>(null);

  const [loading, setLoading] = useState<"idle" | "catalog" | "solve">("idle");
  const [error, setError] = useState<string | null>(null);

  const toggleCat = useCallback((c: string) => {
    setRequiredCats((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    );
  }, []);

  const loadCatalogStats = useCallback(
    async (forStyle?: BudgetStyle) => {
      setLoading("catalog");
      setError(null);
      try {
        const res = await fetch("/api/director/budget/catalog", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            style: forStyle ?? style,
            limit: 50,
            sort: sort === "none" ? null : sort,
            histogram_bins: 8,
          }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
          setError(j.error ?? "Catalog load failed");
          return;
        }
        const data = (await res.json()) as BudgetCatalog;
        setCatalog(data);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Network error");
      } finally {
        setLoading("idle");
      }
    },
    [style, sort]
  );

  const runSolve = useCallback(async () => {
    if (requiredCats.length === 0) {
      setError("Pick at least one required category.");
      return;
    }
    setLoading("solve");
    setError(null);
    try {
      const body = {
        budget,
        style,
        required_categories: requiredCats,
        ...(solver === "hybrid" ? { iterations } : {}),
      };
      const res = await fetch(`/api/budget/${solver}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setError(j.error ?? "Solver failed");
        return;
      }
      const data = (await res.json()) as BudgetBasket;
      setBasket(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    } finally {
      setLoading("idle");
    }
  }, [budget, style, requiredCats, solver, iterations]);

  // Hydrate from session
  const hydrate = useCallback(
    (snap: {
      budget: number;
      style: BudgetStyle;
      requiredCats: string[];
      solver: SolverChoice;
      iterations: number;
    }) => {
      setBudget(snap.budget);
      setStyle(snap.style);
      setRequiredCats(snap.requiredCats);
      setSolver(snap.solver);
      setIterations(snap.iterations);
    },
    []
  );

  return {
    budget,
    setBudget,
    style,
    setStyle,
    requiredCats,
    toggleCat,
    solver,
    setSolver,
    iterations,
    setIterations,
    sort,
    setSort,
    catalog,
    basket,
    loading,
    error,
    clearError: () => setError(null),
    loadCatalogStats,
    runSolve,
    hydrate,
  };
}

export type UseBudgetReturn = ReturnType<typeof useBudget>;
