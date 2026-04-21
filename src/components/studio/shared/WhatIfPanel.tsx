/**
 * WhatIfPanel — hypothetical change previewer.
 *
 * Three modes:
 *   - Add:     pick category → see fit + score impact
 *   - Remove:  pick existing piece → see freed space + opportunities
 *   - Replace: pick existing + new category → see before/after score
 *
 * Runs preview-only. If user likes the result, they click "Apply" —
 * which fires the corresponding scene-store mutation. "Discard" clears
 * the analysis.
 *
 * Collapsed by default as a tab strip. Expands when user picks a mode.
 */

"use client";

import { useState, useMemo } from "react";
import {
  Plus,
  Minus,
  Repeat,
  AlertCircle,
  Check,
  X,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { StudioSectionLabel } from "@/components/studio-ui";
import { useWhatIf, type WhatIfAnalysis } from "@/hooks/use-what-if";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

type Props = {
  scene: AssembledScene;
  onApplyAdd?: (category: string, dims: { length: number; width: number; height: number }) => void;
  onApplyRemove?: (pieceId: string) => void;
  onApplyReplace?: (
    pieceId: string,
    category: string,
    dims: { length: number; width: number; height: number }
  ) => void;
};

const CATEGORIES = [
  "bed",
  "sofa",
  "chair",
  "desk",
  "table",
  "nightstand",
  "wardrobe",
  "bookshelf",
  "coffee_table",
  "tv_stand",
] as const;

// Reasonable default dimensions for each category (meters)
const DEFAULT_DIMS: Record<string, { length: number; width: number; height: number }> = {
  bed: { length: 2.0, width: 1.6, height: 0.5 },
  sofa: { length: 2.2, width: 0.9, height: 0.85 },
  chair: { length: 0.55, width: 0.55, height: 0.9 },
  desk: { length: 1.4, width: 0.7, height: 0.75 },
  table: { length: 1.2, width: 0.7, height: 0.75 },
  nightstand: { length: 0.5, width: 0.4, height: 0.55 },
  wardrobe: { length: 1.2, width: 0.6, height: 2.0 },
  bookshelf: { length: 0.9, width: 0.3, height: 1.8 },
  coffee_table: { length: 1.0, width: 0.5, height: 0.4 },
  tv_stand: { length: 1.6, width: 0.4, height: 0.5 },
};

type Mode = "add" | "remove" | "replace" | null;

export function WhatIfPanel({
  scene,
  onApplyAdd,
  onApplyRemove,
  onApplyReplace,
}: Props) {
  const [mode, setMode] = useState<Mode>(null);
  const [addCategory, setAddCategory] = useState<string>("chair");
  const [removePieceId, setRemovePieceId] = useState<string | null>(null);
  const [replacePieceId, setReplacePieceId] = useState<string | null>(null);
  const [replaceCategory, setReplaceCategory] = useState<string>("chair");

  const whatIf = useWhatIf();

  const piecesForRemove = scene.pieces;

  const analysis = whatIf.analysis;

  const doApply = () => {
    if (whatIf.kind === "add" && onApplyAdd) {
      const dims = DEFAULT_DIMS[addCategory] ?? { length: 1, width: 1, height: 0.8 };
      onApplyAdd(addCategory, dims);
    } else if (whatIf.kind === "remove" && onApplyRemove && removePieceId) {
      onApplyRemove(removePieceId);
    } else if (whatIf.kind === "replace" && onApplyReplace && replacePieceId) {
      const dims = DEFAULT_DIMS[replaceCategory] ?? { length: 1, width: 1, height: 0.8 };
      onApplyReplace(replacePieceId, replaceCategory, dims);
    }
    whatIf.clear();
    setMode(null);
  };

  const doDiscard = () => {
    whatIf.clear();
  };

  return (
    <div className="border-border flex flex-col gap-2 border-b px-3 py-3">
      <StudioSectionLabel meta="preview-only" title="Preview hypothetical changes before committing: add a piece, remove one, or replace. Shows the score impact and any cascade effects.">What if…</StudioSectionLabel>

      {/* Mode tabs */}
      <div className="grid grid-cols-3 gap-0.5">
        <ModeTab
          active={mode === "add"}
          icon={<Plus className="h-3 w-3" />}
          label="Add"
          onClick={() => {
            setMode(mode === "add" ? null : "add");
            whatIf.clear();
          }}
        />
        <ModeTab
          active={mode === "remove"}
          icon={<Minus className="h-3 w-3" />}
          label="Remove"
          onClick={() => {
            setMode(mode === "remove" ? null : "remove");
            whatIf.clear();
          }}
        />
        <ModeTab
          active={mode === "replace"}
          icon={<Repeat className="h-3 w-3" />}
          label="Replace"
          onClick={() => {
            setMode(mode === "replace" ? null : "replace");
            whatIf.clear();
          }}
        />
      </div>

      {/* Add mode */}
      {mode === "add" && (
        <div className="flex flex-col gap-1.5">
          <select
            value={addCategory}
            onChange={(e) => setAddCategory(e.target.value)}
            className="font-body border-border bg-card hover:border-accent border px-1.5 py-0.5 text-[10px] outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const dims = DEFAULT_DIMS[addCategory] ?? {
                length: 1,
                width: 1,
                height: 0.8,
              };
              whatIf.runAdd(scene, { category: addCategory, ...dims });
            }}
            disabled={whatIf.loading}
            className="font-ui border-accent hover:bg-accent/10 text-accent border px-2 py-1 text-[10px] uppercase tracking-wider"
          >
            {whatIf.loading ? "Analyzing…" : "Preview"}
          </button>
        </div>
      )}

      {/* Remove mode */}
      {mode === "remove" && (
        <div className="flex flex-col gap-1.5">
          <select
            value={removePieceId ?? ""}
            onChange={(e) => setRemovePieceId(e.target.value || null)}
            className="font-body border-border bg-card hover:border-accent border px-1.5 py-0.5 text-[10px] outline-none"
          >
            <option value="">— pick a piece —</option>
            {piecesForRemove.map((p) => (
              <option key={p.id} value={p.id}>
                {p.category} ({p.id})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (removePieceId) whatIf.runRemove(scene, removePieceId);
            }}
            disabled={whatIf.loading || !removePieceId}
            className={cn(
              "font-ui border px-2 py-1 text-[10px] uppercase tracking-wider",
              removePieceId && !whatIf.loading
                ? "border-accent hover:bg-accent/10 text-accent"
                : "border-border/50 text-muted-foreground/50 cursor-not-allowed"
            )}
          >
            {whatIf.loading ? "Analyzing…" : "Preview"}
          </button>
        </div>
      )}

      {/* Replace mode */}
      {mode === "replace" && (
        <div className="flex flex-col gap-1.5">
          <select
            value={replacePieceId ?? ""}
            onChange={(e) => setReplacePieceId(e.target.value || null)}
            className="font-body border-border bg-card hover:border-accent border px-1.5 py-0.5 text-[10px] outline-none"
          >
            <option value="">— piece to replace —</option>
            {piecesForRemove.map((p) => (
              <option key={p.id} value={p.id}>
                {p.category} ({p.id})
              </option>
            ))}
          </select>
          <select
            value={replaceCategory}
            onChange={(e) => setReplaceCategory(e.target.value)}
            className="font-body border-border bg-card hover:border-accent border px-1.5 py-0.5 text-[10px] outline-none"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                with {c.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!replacePieceId) return;
              const dims = DEFAULT_DIMS[replaceCategory] ?? {
                length: 1,
                width: 1,
                height: 0.8,
              };
              whatIf.runReplace(scene, {
                pieceId: replacePieceId,
                category: replaceCategory,
                ...dims,
              });
            }}
            disabled={whatIf.loading || !replacePieceId}
            className={cn(
              "font-ui border px-2 py-1 text-[10px] uppercase tracking-wider",
              replacePieceId && !whatIf.loading
                ? "border-accent hover:bg-accent/10 text-accent"
                : "border-border/50 text-muted-foreground/50 cursor-not-allowed"
            )}
          >
            {whatIf.loading ? "Analyzing…" : "Preview"}
          </button>
        </div>
      )}

      {/* Loading state */}
      {whatIf.loading && (
        <div className="bg-muted/20 flex items-center gap-1.5 px-2 py-1.5">
          <Loader2 className="text-muted-foreground h-3 w-3 animate-spin" />
          <span className="font-body text-muted-foreground text-[10px]">
            Running analysis…
          </span>
        </div>
      )}

      {/* Error state */}
      {whatIf.error && (
        <div className="bg-destructive/5 border-destructive/30 flex items-start gap-1.5 border px-2 py-1.5">
          <AlertCircle className="text-destructive mt-0.5 h-3 w-3 shrink-0" />
          <span className="font-body text-destructive text-[10px]">
            {whatIf.error}
          </span>
        </div>
      )}

      {/* Results */}
      {analysis && !whatIf.loading && (
        <>
          <AnalysisDisplay
            analysis={analysis}
            kind={whatIf.kind}
            onApply={doApply}
            onDiscard={doDiscard}
          />
          {/* When Add analysis says it doesn't fit, offer an explanation. */}
          {whatIf.kind === "add" &&
            !(analysis.feasible ?? analysis.can_fit ?? false) && (
              <InfeasibilityExplainer
                scene={scene}
                requestedItem={addCategory}
              />
            )}
        </>
      )}
    </div>
  );
}

// ======================================================================
// Subcomponents
// ======================================================================

function ModeTab({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "font-ui inline-flex items-center justify-center gap-1 border px-1.5 py-1 text-[9px] uppercase tracking-wider transition-colors",
        active
          ? "border-accent bg-accent/10 text-accent"
          : "border-border text-muted-foreground hover:border-accent/50 hover:text-foreground"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function AnalysisDisplay({
  analysis,
  kind,
  onApply,
  onDiscard,
}: {
  analysis: WhatIfAnalysis;
  kind: "add" | "remove" | "replace" | null;
  onApply: () => void;
  onDiscard: () => void;
}) {
  const feasible = useMemo(() => {
    // v2's analyzer returns `feasible` for add, `fits_in_place` for replace,
    // and remove always succeeds (just reports freed_space).
    if (kind === "remove") return true;
    if (kind === "add") return analysis.feasible ?? analysis.can_fit ?? false;
    if (kind === "replace") return analysis.fits_in_place ?? false;
    return false;
  }, [analysis, kind]);

  const scoreDelta = useMemo(() => {
    if (typeof analysis.estimated_score_change === "number") {
      return analysis.estimated_score_change;
    }
    if (
      typeof analysis.score_before === "number" &&
      typeof analysis.score_after === "number"
    ) {
      return analysis.score_after - analysis.score_before;
    }
    return null;
  }, [analysis]);

  const cascading =
    analysis.cascading_changes_required ??
    analysis.minimum_changes_required ??
    [];

  return (
    <div className="border-border bg-muted/20 flex flex-col gap-1.5 border px-2 py-2">
      {/* Feasibility + score delta */}
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "font-ui text-[10px] uppercase tracking-wider",
            feasible ? "text-accent" : "text-destructive"
          )}
        >
          {kind === "remove"
            ? "Will free space"
            : feasible
              ? "Fits"
              : "Doesn't fit"}
        </span>
        {scoreDelta !== null && (
          <span
            className={cn(
              "font-ui text-[10px] tabular-nums",
              scoreDelta >= 0 ? "text-accent" : "text-destructive"
            )}
          >
            {scoreDelta >= 0 ? "+" : ""}
            {scoreDelta.toFixed(1)} pts
          </span>
        )}
      </div>

      {/* Recommendation */}
      {analysis.recommendation && (
        <p className="font-body text-foreground/80 text-[10px] italic leading-tight">
          {analysis.recommendation}
        </p>
      )}

      {/* Cascading changes */}
      {cascading.length > 0 && (
        <div className="border-border/50 border-t pt-1">
          <p className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
            Cascading: {cascading.length} piece{cascading.length === 1 ? "" : "s"}
          </p>
        </div>
      )}

      {/* Opportunities (remove only) */}
      {analysis.opportunities && analysis.opportunities.length > 0 && (
        <div className="border-border/50 border-t pt-1">
          <p className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
            Opportunities
          </p>
          <ul className="font-body text-foreground/80 text-[10px]">
            {analysis.opportunities.slice(0, 3).map((op, i) => (
              <li key={i}>• {op}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Apply / Discard */}
      <div className="border-border/50 mt-0.5 flex gap-1 border-t pt-1.5">
        <button
          type="button"
          onClick={onApply}
          disabled={!feasible}
          className={cn(
            "font-ui inline-flex flex-1 items-center justify-center gap-1 border px-2 py-1 text-[9px] uppercase tracking-wider",
            feasible
              ? "border-accent bg-accent text-accent-foreground hover:bg-accent/90"
              : "border-border/50 text-muted-foreground/50 cursor-not-allowed"
          )}
        >
          <Check className="h-2.5 w-2.5" />
          Apply
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="font-ui border-border text-muted-foreground hover:text-foreground inline-flex items-center justify-center gap-1 border px-2 py-1 text-[9px] uppercase tracking-wider"
        >
          <X className="h-2.5 w-2.5" />
          Discard
        </button>
      </div>
    </div>
  );
}

// ======================================================================
// InfeasibilityExplainer — surfaces v2's FeasibilityExplainer when Add
// analysis says "doesn't fit". Fires /api/infeasibility on demand.
// ======================================================================

function InfeasibilityExplainer({
  scene,
  requestedItem,
}: {
  scene: AssembledScene;
  requestedItem: string;
}) {
  const [explanation, setExplanation] = useState<{
    reason?: string;
    suggestions?: string[];
    [key: string]: unknown;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchExplanation = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/director/infeasibility", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene, requested_item: requestedItem }),
      });
      const data = (await res.json()) as typeof explanation & { error?: string };
      if (!res.ok || data?.error) {
        setError(data?.error ?? `Request failed (${res.status})`);
        return;
      }
      setExplanation(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch");
    } finally {
      setLoading(false);
    }
  };

  if (!explanation && !loading && !error) {
    return (
      <button
        type="button"
        onClick={fetchExplanation}
        className="font-ui border-border text-muted-foreground hover:text-foreground hover:border-accent border px-2 py-1 text-[9px] uppercase tracking-wider"
      >
        Why doesn't it fit?
      </button>
    );
  }
  if (loading) {
    return (
      <p className="font-body text-muted-foreground text-[10px] italic">
        Explaining…
      </p>
    );
  }
  if (error) {
    return (
      <p className="font-body text-destructive text-[10px] italic">{error}</p>
    );
  }
  return (
    <div className="border-border bg-muted/20 flex flex-col gap-1 border px-2 py-1.5">
      <p className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
        Why it doesn't fit
      </p>
      {explanation?.reason && (
        <p className="font-body text-foreground/90 text-[10px] leading-snug">
          {explanation.reason}
        </p>
      )}
      {explanation?.suggestions && explanation.suggestions.length > 0 && (
        <ul className="font-body text-foreground/80 text-[10px]">
          {explanation.suggestions.slice(0, 4).map((s, i) => (
            <li key={i}>• {s}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
