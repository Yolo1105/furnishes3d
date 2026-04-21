"use client";

/**
 * BudgetShell — main UI for /budget route.
 *
 * Three-column layout:
 *   Left: filters (style, budget, required categories, max per cat)
 *   Center: results (knapsack basket + total)
 *   Right: catalog stats (per-category price distribution)
 *
 * Uses /api/director/budget/* via lib/director/client.ts.
 */

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { LoadingState } from "@/components/shared/StateDisplays";
import {
  browseBudgetCatalog,
  solveBudgetKnapsack,
  solveBudgetHybrid,
  type BudgetCatalogResponse,
  type BudgetKnapsackResponse,
} from "@/lib/director/client";

const DEFAULT_CATEGORIES = ["beds", "chairs", "tables", "storage", "lighting"];
const DEFAULT_STYLE = "Scandinavian";

export function BudgetShell() {
  // State
  const [style, setStyle] = useState(DEFAULT_STYLE);
  const [budget, setBudget] = useState(3000);
  const [required, setRequired] = useState<string[]>(["beds"]);
  const [maxPerCat, setMaxPerCat] = useState(2);
  const [mode, setMode] = useState<"knapsack" | "hybrid">("knapsack");

  const [catalog, setCatalog] = useState<BudgetCatalogResponse | null>(null);
  const [result, setResult] = useState<BudgetKnapsackResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load catalog stats on mount + when style changes
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setError(null);
      try {
        const res = await browseBudgetCatalog({
          style,
          limit: 50,
          histogram_bins: 6,
        });
        if (!cancelled) setCatalog(res);
      } catch (err) {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Catalog load failed");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [style]);

  const toggleCategory = (cat: string) =>
    setRequired((r) =>
      r.includes(cat) ? r.filter((c) => c !== cat) : [...r, cat]
    );

  const solve = useCallback(async () => {
    if (required.length === 0) {
      toast.error("Pick at least one category");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const solver = mode === "hybrid" ? solveBudgetHybrid : solveBudgetKnapsack;
      const res = await solver({
        budget,
        style,
        required_categories: required,
        max_items_per_category: maxPerCat,
        ...(mode === "hybrid" ? { iterations: 500 } : {}),
      });
      setResult(res);
      if (res.status === "infeasible") {
        toast.error("Budget too low to satisfy requirements");
      } else {
        toast.success(
          `${mode === "hybrid" ? "SA" : "Knapsack"} solved — ${res.basket.length} items · $${res.total}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Solver failed");
    } finally {
      setLoading(false);
    }
  }, [budget, style, required, maxPerCat, mode]);

  const styles = catalog?.available_styles ?? [];
  const categories = catalog?.available_categories ?? DEFAULT_CATEGORIES;

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left: filters */}
      <aside className="flex w-80 flex-shrink-0 flex-col gap-3 overflow-y-auto border-r border-[#E8DDD0] bg-[#FDF8F3] p-4">
        <div>
          <a
            href="/"
            className="text-[11px] text-[#8A7461] hover:text-[#5C4A3A]"
          >
            ← Back to viewer
          </a>
          <h1 className="mt-1 text-sm font-medium text-[#5C4A3A]">Budget</h1>
          <p className="text-[11px] text-[#8A7461]">
            Optimize a furniture basket from the catalog.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
            Style
          </label>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="w-full rounded border border-[#E8DDD0] bg-white p-2 text-xs text-[#5C4A3A]"
          >
            {styles.length > 0 ? (
              styles.map((s) => <option key={s}>{s}</option>)
            ) : (
              <option>{style}</option>
            )}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
            Budget (USD)
          </label>
          <input
            type="number"
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value) || 0)}
            min={50}
            step={100}
            className="w-full rounded border border-[#E8DDD0] bg-white p-2 text-xs text-[#5C4A3A]"
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
            Required categories
          </label>
          <div className="flex flex-wrap gap-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategory(cat)}
                className={`rounded border px-2 py-0.5 text-[11px] ${
                  required.includes(cat)
                    ? "border-[#C4915A] bg-[#F0E1CD] text-[#5C4A3A]"
                    : "border-[#E8DDD0] bg-white text-[#8A7461]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
            Max items per category
          </label>
          <input
            type="range"
            value={maxPerCat}
            onChange={(e) => setMaxPerCat(Number(e.target.value))}
            min={1}
            max={10}
            className="w-full"
          />
          <div className="text-[11px] text-[#8A7461]">{maxPerCat}</div>
        </div>

        <div>
          <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
            Solver
          </label>
          <div className="flex gap-1">
            {(["knapsack", "hybrid"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`flex-1 rounded border px-2 py-1 text-[11px] ${
                  mode === m
                    ? "border-[#C4915A] bg-[#F0E1CD] text-[#5C4A3A]"
                    : "border-[#E8DDD0] bg-white text-[#8A7461]"
                }`}
              >
                {m === "knapsack" ? "Greedy + DP" : "SA refinement"}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={solve}
          disabled={loading}
          className="rounded bg-[#C4915A] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
        >
          {loading ? "Solving…" : "Find optimal basket"}
        </button>

        {error && (
          <div className="rounded border border-[#B85C4A] bg-[#FBEEE8] p-2 text-[11px] text-[#B85C4A]">
            {error}
          </div>
        )}
      </aside>

      {/* Center: results */}
      <section className="flex-1 overflow-y-auto p-6">
        <h2 className="mb-3 text-sm font-medium text-[#5C4A3A]">Basket</h2>

        {!result && (
          <div className="rounded border border-[#E8DDD0] bg-white p-4 text-[11px] text-[#8A7461]">
            Set your preferences on the left and click &ldquo;Find optimal basket&rdquo;.
          </div>
        )}

        {result && (
          <>
            <div className="mb-4 flex gap-4">
              <Stat label="Items" value={String(result.basket.length)} />
              <Stat label="Total" value={`$${result.total.toLocaleString()}`} />
              <Stat
                label="Remaining"
                value={`$${result.remaining.toLocaleString()}`}
              />
              <Stat label="Status" value={result.status} />
            </div>

            {result.missing_categories.length > 0 && (
              <div className="mb-3 rounded border border-[#E8C97A] bg-[#FBF3D8] p-2 text-[11px] text-[#7A5F1C]">
                Missing categories (budget too low):{" "}
                {result.missing_categories.join(", ")}
              </div>
            )}

            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E8DDD0] text-left text-[10px] uppercase tracking-wider text-[#ADA093]">
                  <th className="pb-1">#</th>
                  <th className="pb-1">Category</th>
                  <th className="pb-1">Style</th>
                  <th className="pb-1 text-right">Price</th>
                </tr>
              </thead>
              <tbody>
                {result.basket.map((item, i) => (
                  <tr
                    key={i}
                    className="border-b border-[#E8DDD0]/60 text-[#5C4A3A]"
                  >
                    <td className="py-1">{i + 1}</td>
                    <td>{item.category}</td>
                    <td>{item.style}</td>
                    <td className="text-right">
                      ${item.price.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {result.notes.length > 0 && (
              <div className="mt-3 text-[10px] text-[#8A7461]">
                <div className="mb-1 uppercase tracking-wider text-[#ADA093]">
                  Notes
                </div>
                <ul className="list-inside list-disc">
                  {result.notes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      {/* Right: catalog stats */}
      <aside className="w-72 flex-shrink-0 overflow-y-auto border-l border-[#E8DDD0] bg-[#FDF8F3] p-4">
        <h3 className="mb-2 text-[10px] uppercase tracking-wider text-[#ADA093]">
          Catalog stats
        </h3>
        {!catalog && (
          <LoadingState label="Loading…" size="inline" />
        )}
        {catalog && (
          <div className="flex flex-col gap-3">
            {Object.entries(catalog.stats_by_category)
              .slice(0, 8)
              .map(([cat, stats]) => (
                <div
                  key={cat}
                  className="rounded border border-[#E8DDD0] bg-white p-2"
                >
                  <div className="mb-1 text-xs font-medium text-[#5C4A3A]">
                    {cat}
                  </div>
                  <div className="text-[10px] text-[#8A7461]">
                    {stats.count} items · ${stats.min} – ${stats.max} · median $
                    {stats.p50}
                  </div>
                </div>
              ))}
          </div>
        )}
      </aside>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-[#E8DDD0] bg-white px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-[#ADA093]">
        {label}
      </div>
      <div className="text-sm font-medium text-[#5C4A3A]">{value}</div>
    </div>
  );
}
