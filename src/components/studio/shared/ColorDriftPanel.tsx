/**
 * ColorDriftPanel — analyze palette coherence, suggest + apply tints to pieces.
 *
 * How it works:
 *   1. For each placed piece with a loaded mesh, the parent page reports its
 *      dominant color (sampled via Three.js material introspection — falls
 *      back to a neutral gray if the mesh isn't ready).
 *   2. We POST sampled colors + current style palette to
 *      /api/corrections/color-analyze, get ΔE drift per piece.
 *   3. User sees severity breakdown. Click "Apply correction (40%)" to call
 *      /api/corrections/color-suggest-tints and write tint RGB values back
 *      into each piece's `colorTint` field in studio state.
 *   4. PlacedPieceMesh reads `piece.colorTint` and applies it as a Three.js
 *      material.color multiplier.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { friendlyError } from "@/lib/utils/friendly-error";
import { StudioSectionLabel } from "@/components/studio-ui";

type DriftPiece = {
  piece_id: string;
  dominant_hex: string;
  closest_palette_key: string | null;
  closest_palette_hex: string;
  delta_e: number;
  drift_level: "aligned" | "slight" | "moderate" | "severe";
};

type Analysis = {
  pieces: DriftPiece[];
  average_delta_e: number;
  max_delta_e: number;
  palette_coherence_score: number;
};

type Tint = {
  piece_id: string;
  current_hex: string;
  target_hex: string;
  tint_rgb: number[];
  tint_hex: string;
  nudged_hex: string;
  delta_e_before: number;
};

type Props = {
  sampledColors: Array<{ piece_id: string; dominant_hex: string }>;
  palette: Record<string, string>;
  onApplyTints?: (tints: Tint[]) => void;
  autoLoad?: boolean;
};

const LEVEL_STYLES: Record<DriftPiece["drift_level"], string> = {
  aligned: "bg-accent",
  slight: "bg-[var(--fur-accent-muted)]",
  moderate: "bg-yellow-500/60",
  severe: "bg-destructive/60",
};

export function ColorDriftPanel({
  sampledColors,
  palette,
  onApplyTints,
  autoLoad = true,
}: Props) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strength, setStrength] = useState(0.4);

  const analyze = useCallback(async () => {
    if (!sampledColors.length) {
      setAnalysis(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const r = await fetch("/api/director/corrections/color-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sampled_colors: sampledColors, palette }),
      });
      if (!r.ok) throw new Error(`Analyze failed: ${r.status}`);
      setAnalysis(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setLoading(false);
    }
  }, [sampledColors, palette]);

  const apply = useCallback(async () => {
    if (!sampledColors.length || !onApplyTints) return;
    setApplying(true);
    setError(null);
    try {
      const r = await fetch("/api/director/corrections/color-suggest-tints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sampled_colors: sampledColors,
          palette,
          strength,
        }),
      });
      if (!r.ok) throw new Error(`Suggest tints failed: ${r.status}`);
      const data = await r.json();
      onApplyTints(data.tints || []);
      // Re-analyze after a short delay so the user sees improvement
      setTimeout(analyze, 200);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Apply failed");
    } finally {
      setApplying(false);
    }
  }, [sampledColors, palette, strength, onApplyTints, analyze]);

  useEffect(() => {
    if (autoLoad && sampledColors.length) analyze();
  }, [autoLoad, sampledColors, analyze]);

  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <div className="flex items-center justify-between">
        <StudioSectionLabel
          title="Measures how well the generated furniture colors match the intended style palette. Shows per-piece CIEDE2000 distance and flags pieces that drift."
          meta={
            analysis
              ? `${Math.round(analysis.palette_coherence_score)}%`
              : undefined
          }
        >
          Color coherence
        </StudioSectionLabel>
        <button
          type="button"
          onClick={analyze}
          disabled={loading}
          className="text-muted-foreground hover:text-foreground disabled:opacity-40"
          aria-label="Re-analyze"
        >
          <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} />
        </button>
      </div>

      {error && (
        <div className="border-destructive/30 bg-destructive/5 text-destructive font-body border px-2 py-1 text-[10px]">
          {friendlyError(error)}
        </div>
      )}

      {!analysis && !error && (
        <p className="font-body text-muted-foreground text-[10px] italic">
          {loading
            ? "Analyzing…"
            : sampledColors.length === 0
              ? "No pieces sampled yet"
              : "Click refresh"}
        </p>
      )}

      {analysis && analysis.pieces.length > 0 && (
        <>
          <div className="space-y-1.5">
            {analysis.pieces.map((p) => (
              <div
                key={p.piece_id}
                className="font-body flex items-center gap-2 text-[10px]"
              >
                <div
                  className="border-border h-3 w-3 shrink-0 border"
                  style={{ backgroundColor: p.dominant_hex }}
                  aria-label={`Current: ${p.dominant_hex}`}
                />
                <span className="text-muted-foreground">→</span>
                <div
                  className="border-border h-3 w-3 shrink-0 border"
                  style={{ backgroundColor: p.closest_palette_hex }}
                  aria-label={`Target: ${p.closest_palette_hex}`}
                />
                <span className="text-foreground flex-1 truncate font-mono text-[9px]">
                  {p.piece_id}
                </span>
                <div className="flex items-center gap-1">
                  <div className="bg-muted relative h-1 w-12 overflow-hidden">
                    <div
                      className={cn("h-full", LEVEL_STYLES[p.drift_level])}
                      style={{ width: `${Math.min(100, (p.delta_e / 40) * 100)}%` }}
                    />
                  </div>
                  <span className="text-muted-foreground w-7 text-right tabular-nums">
                    {p.delta_e.toFixed(1)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {onApplyTints && analysis.average_delta_e > 5 && (
            <div className="border-border mt-1 flex flex-col gap-1.5 border-t pt-2">
              <div className="font-ui flex items-center justify-between text-[10px]">
                <label
                  htmlFor="drift-strength"
                  className="text-muted-foreground uppercase tracking-[0.08em] text-[9px]"
                >
                  Strength
                </label>
                <span className="text-foreground tabular-nums">
                  {Math.round(strength * 100)}%
                </span>
              </div>
              <input
                id="drift-strength"
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={strength}
                onChange={(e) => setStrength(parseFloat(e.target.value))}
                className="accent-accent h-1 w-full"
              />
              <button
                type="button"
                onClick={apply}
                disabled={applying}
                className="border-accent bg-accent text-accent-foreground hover:bg-accent/90 font-ui flex items-center justify-center gap-1.5 border px-2 py-1.5 text-[10px] uppercase tracking-[0.08em] transition-colors disabled:opacity-40"
              >
                <Sparkles className="h-3 w-3" />
                {applying ? "Applying…" : "Apply correction"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export type { Tint };
