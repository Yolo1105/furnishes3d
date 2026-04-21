/**
 * LayoutQualityPanel — inline quality breakdown for the Room tab.
 *
 * Calls /api/layout-quality (proxy to Python /design/layout/score-breakdown
 * + /design/layout/metrics) and renders:
 *   - Per-component score bars (alignment, clearance, window, rotation)
 *   - Aggregate metrics row (density, balance, diversity, spacing)
 *   - Any flagged issues
 *
 * Designed to live in the right rail of the Room tab, below the piece list.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Info } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { friendlyError } from "@/lib/utils/friendly-error";
import { StudioSectionLabel } from "@/components/studio-ui";

type ScoreComponent = {
  score: number;
  max: number;
  issues: string[];
};

type Breakdown = {
  components: Record<string, ScoreComponent>;
  total: number;
  max_total: number;
  normalized: number;
};

type Metrics = {
  density: number;
  balance: number;
  type_diversity: number;
  average_spacing: number;
};

type Props = {
  scene: unknown; // AssembledScene - serialized before POSTing
  autoLoad?: boolean;
};

const COMPONENT_LABELS: Record<string, string> = {
  alignment: "Alignment",
  clearance: "Clearance",
  window_bonus: "Window proximity",
  rotation_bonus: "Rotation",
};

export function LayoutQualityPanel({ scene, autoLoad = true }: Props) {
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!scene) return;
    setLoading(true);
    setError(null);
    try {
      const [bdRes, mRes] = await Promise.all([
        fetch("/api/director/layout-quality/score-breakdown", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene }),
        }),
        fetch("/api/director/layout-quality/metrics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene }),
        }),
      ]);
      if (!bdRes.ok) throw new Error(`Breakdown: ${bdRes.status}`);
      if (!mRes.ok) throw new Error(`Metrics: ${mRes.status}`);
      setBreakdown(await bdRes.json());
      setMetrics(await mRes.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [scene]);

  useEffect(() => {
    if (autoLoad && scene) load();
  }, [autoLoad, scene, load]);

  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <div className="flex items-center justify-between">
        <StudioSectionLabel
          meta={
            breakdown
              ? `${Math.round(breakdown.normalized * 100)}%`
              : undefined
          }
        >
          Layout quality
        </StudioSectionLabel>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-40"
          aria-label="Refresh quality"
        >
          <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
        </button>
      </div>

      {error && (
        <div className="border-destructive/30 bg-destructive/5 text-destructive font-body border px-2 py-1 text-[10px]">
          {friendlyError(error)}
        </div>
      )}

      {!breakdown && !error && (
        <p className="font-body text-muted-foreground text-[10px] italic">
          {loading ? "Analyzing…" : "No breakdown yet"}
        </p>
      )}

      {breakdown && (
        <div className="space-y-2">
          {Object.entries(breakdown.components).map(([key, comp]) => {
            const pct = (comp.score / comp.max) * 100;
            const label = COMPONENT_LABELS[key] ?? key;
            return (
              <div key={key} className="space-y-0.5">
                <div className="font-ui flex items-baseline justify-between text-[10px]">
                  <span className="text-foreground">{label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {comp.score.toFixed(1)} / {comp.max.toFixed(0)}
                  </span>
                </div>
                <div className="bg-muted relative h-1 w-full overflow-hidden">
                  <div
                    className={cn(
                      "h-full transition-all",
                      pct > 75
                        ? "bg-accent"
                        : pct > 40
                          ? "bg-[var(--fur-accent-muted)] border-r border-accent"
                          : "bg-destructive/40"
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {comp.issues.length > 0 && (
                  <p className="font-body text-muted-foreground text-[10px] italic leading-tight pt-0.5">
                    {comp.issues[0]}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {metrics && (
        <div className="border-border mt-1 border-t pt-2">
          <div className="font-ui text-muted-foreground text-[9px] uppercase tracking-[0.12em] mb-1.5">
            Metrics
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-body text-[10px]">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Density</span>
              <span className="text-foreground tabular-nums">
                {(metrics.density * 100).toFixed(0)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Balance</span>
              <span className="text-foreground tabular-nums">
                {(metrics.balance * 100).toFixed(0)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Variety</span>
              <span className="text-foreground tabular-nums">
                {metrics.type_diversity}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Spacing</span>
              <span className="text-foreground tabular-nums">
                {metrics.average_spacing.toFixed(1)}m
              </span>
            </div>
          </div>
        </div>
      )}

      {breakdown && (
        <div className="text-muted-foreground flex items-start gap-1 text-[9px] italic leading-tight">
          <Info className="mt-0.5 h-2.5 w-2.5 shrink-0" />
          <span>
            Scored by v2 rule-integrated scorer ({breakdown.total.toFixed(1)}/
            {breakdown.max_total.toFixed(0)}) + per-component breakdown from
            master&apos;s reward components.
          </span>
        </div>
      )}
    </div>
  );
}
