/**
 * BudgetLeftPanel — left rail of the Budget tab.
 *
 * Sections: Style, Budget, Required categories, Solver, Run.
 */

"use client";

import { Sparkles, DollarSign } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  Button,
  Input,
  SegmentedControl,
  StudioSectionLabel,
} from "@/components/studio-ui";
import { SparkBars } from "@/components/studio/shared/SparkBars";
import {
  BUDGET_STYLES,
  type BudgetStyle,
} from "@/lib/studio/studio-types";
import type { UseBudgetReturn } from "@/hooks/use-budget";

// The 12 studio-side categories we let users ask for. Backend maps these
// to its 6 catalog categories.
const REQUIRABLE_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: "bed", label: "Bed" },
  { key: "sofa", label: "Sofa" },
  { key: "chair", label: "Chair" },
  { key: "armchair", label: "Armchair" },
  { key: "table", label: "Table" },
  { key: "desk", label: "Desk" },
  { key: "nightstand", label: "Nightstand" },
  { key: "floor_lamp", label: "Floor lamp" },
  { key: "wardrobe", label: "Wardrobe" },
  { key: "bookshelf", label: "Bookshelf" },
];

type Props = {
  budget: UseBudgetReturn;
};

export function BudgetLeftPanel({ budget: b }: Props) {
  const disabled = b.loading !== "idle";

  return (
    <div className="flex flex-col gap-5">
      {/* Style */}
      <section>
        <StudioSectionLabel meta={b.style}>Style</StudioSectionLabel>
        <div className="grid grid-cols-2 gap-1">
          {BUDGET_STYLES.slice(0, 12).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => b.setStyle(s as BudgetStyle)}
              disabled={disabled}
              className={cn(
                "border px-2 py-1.5 text-left transition-colors",
                b.style === s
                  ? "border-accent bg-[var(--fur-accent-light)] text-foreground"
                  : "border-border bg-muted/40 text-muted-foreground hover:text-foreground hover:border-accent/40",
                disabled && "opacity-50"
              )}
            >
              <span className="font-ui text-[11px] font-medium">{s}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Budget slider */}
      <section>
        <StudioSectionLabel>Budget</StudioSectionLabel>
        <div className="flex items-center gap-2">
          <DollarSign className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
          <Input
            type="number"
            value={b.budget}
            onChange={(e) => b.setBudget(parseInt(e.target.value, 10) || 0)}
            min={50}
            max={50_000}
            step={50}
            className="font-ui text-sm tabular-nums"
            disabled={disabled}
          />
        </div>
        <input
          type="range"
          min={500}
          max={10_000}
          step={100}
          value={b.budget}
          onChange={(e) => b.setBudget(parseInt(e.target.value, 10))}
          disabled={disabled}
          className="mt-2 w-full accent-[var(--accent)]"
        />
        <div className="font-body text-muted-foreground mt-0.5 flex justify-between text-[10px]">
          <span>$500</span>
          <span>$10,000</span>
        </div>
      </section>

      {/* Required categories */}
      <section>
        <StudioSectionLabel meta={`${b.requiredCats.length} selected`}>
          Required pieces
        </StudioSectionLabel>
        <div className="flex flex-wrap gap-1">
          {REQUIRABLE_CATEGORIES.map((c) => {
            const active = b.requiredCats.includes(c.key);
            return (
              <button
                key={c.key}
                type="button"
                onClick={() => b.toggleCat(c.key)}
                disabled={disabled}
                className={cn(
                  "font-ui border px-2 py-1 text-[10px] uppercase tracking-wider transition-colors",
                  active
                    ? "border-accent bg-[var(--fur-accent-light)] text-foreground"
                    : "border-border bg-muted/40 text-muted-foreground hover:text-foreground hover:border-accent/40",
                  disabled && "opacity-50"
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Solver */}
      <section>
        <StudioSectionLabel>Solver</StudioSectionLabel>
        <SegmentedControl<"knapsack" | "hybrid">
          value={b.solver}
          onValueChange={b.setSolver}
          options={[
            { value: "knapsack", label: "Knapsack" },
            { value: "hybrid", label: "Hybrid (SA)" },
          ]}
          className="w-full"
        />
        <p className="font-body text-muted-foreground mt-1.5 text-[10px] italic">
          {b.solver === "knapsack"
            ? "Reserve cheapest of each required + greedy fill. Fast, deterministic."
            : "Knapsack seed + simulated annealing refinement. Explores swaps."}
        </p>
        {b.solver === "hybrid" && (
          <div className="mt-2 flex items-center gap-2">
            <label className="font-ui text-muted-foreground text-[10px] uppercase tracking-wider">
              Iters
            </label>
            <Input
              type="number"
              value={b.iterations}
              onChange={(e) => b.setIterations(parseInt(e.target.value, 10) || 50)}
              min={10}
              max={1000}
              step={50}
              className="font-ui text-sm tabular-nums"
              disabled={disabled}
            />
          </div>
        )}
      </section>

      {/* Error */}
      {b.error && (
        <div className="border-destructive/40 bg-destructive/5 text-destructive font-body flex items-start justify-between gap-2 border px-2 py-1.5 text-xs">
          <span className="break-all">{b.error}</span>
          <button onClick={b.clearError}>✕</button>
        </div>
      )}

      {/* Catalog stats + sort — shown when catalog is loaded */}
      {b.catalog && Object.keys(b.catalog.stats_by_category).length > 0 && (
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <StudioSectionLabel meta={`${b.style}`}>
              Price distribution
            </StudioSectionLabel>
            <SegmentedControl<"none" | "price_asc" | "price_desc">
              value={b.sort}
              onValueChange={b.setSort}
              options={[
                { value: "none", label: "—" },
                { value: "price_asc", label: "↑" },
                { value: "price_desc", label: "↓" },
              ]}
              className="text-[9px]"
            />
          </div>
          <div className="flex flex-col gap-1">
            {Object.entries(b.catalog.stats_by_category).map(([cat, stats]) => (
              <div
                key={cat}
                className="border-border bg-muted/30 flex items-center gap-2 border px-2 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-ui text-foreground text-[10px] uppercase tracking-wider">
                    {cat}
                  </p>
                  <p className="font-body text-muted-foreground text-[9px] tabular-nums">
                    {stats.count} · ${stats.min}–${stats.max} · med ${stats.p50}
                  </p>
                </div>
                {stats.histogram && stats.histogram.counts.length > 0 && (
                  <SparkBars
                    bin_edges={stats.histogram.bin_edges}
                    counts={stats.histogram.counts}
                    width={72}
                    height={22}
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Run */}
      <section>
        <Button
          type="button"
          variant="accent"
          onClick={b.runSolve}
          disabled={disabled || b.requiredCats.length === 0}
          className="w-full"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {b.loading === "solve" ? "Solving…" : "Find furniture"}
        </Button>
      </section>
    </div>
  );
}
