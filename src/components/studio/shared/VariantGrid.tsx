/**
 * VariantGrid — renders N layout variants as 2D top-down thumbnails.
 *
 * Shows a small grid (2×2 or 3×1 depending on count) of top-down
 * diagrams for each variant's piece arrangement. Each thumbnail is:
 *   - A proportional room rectangle
 *   - Scaled piece rectangles with category colors
 *   - Score badge (when available)
 *   - "Pick this" button on hover
 *
 * When a variant is picked, the parent's onPickVariant callback fires
 * with the chosen variant. The parent typically replaces the current
 * scene store and triggers regen of assets (cheap — only positions changed).
 *
 * Design note: 2D top-down previews are intentional. Full 3D renders
 * would be prettier but require N × R3F instances, each loading GLBs,
 * which is both expensive and overkill for a layout-pick decision.
 * Top-down makes the differences obvious at a glance.
 */

"use client";

import { useMemo } from "react";
import { Check, RefreshCw, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { StudioSectionLabel } from "@/components/studio-ui";
import type { Variant } from "@/hooks/use-variants";

type Props = {
  variants: Variant[];
  loading: boolean;
  error: string | null;
  warnings: string[];
  onPickVariant: (variant: Variant) => void;
  onRegenerate: () => void;
  onDismiss: () => void;
  /** Optional: when present, shows a "Compare all" button that calls this. */
  onCompareAll?: () => void;
  /** Optional: when present, shows a "Mix A+B" action enabled when exactly 2 variants exist. */
  onMix?: (scene_a: Variant, scene_b: Variant, keep_from_a: string[]) => void;
};

// Stable category colors — chosen to maximize contrast in a compact grid
const CATEGORY_COLOR: Record<string, string> = {
  bed: "#d46438",
  sofa: "#8d5a3d",
  chair: "#b08968",
  desk: "#6b8e7f",
  table: "#6b8e7f",
  nightstand: "#9a8878",
  wardrobe: "#5c7280",
  bookshelf: "#7b6a8f",
  coffee_table: "#a08060",
  tv_stand: "#4a5568",
  dining_set: "#a0704f",
  shoe_cabinet: "#908070",
};

export function VariantGrid({
  variants,
  loading,
  error,
  warnings,
  onPickVariant,
  onRegenerate,
  onDismiss,
  onCompareAll,
  onMix,
}: Props) {
  // Layout: 3-col for 3 variants, 2×2 for 4, 3×2 for 5-6
  const gridColsClass = useMemo(() => {
    if (variants.length <= 3) return "grid-cols-3";
    if (variants.length === 4) return "grid-cols-2";
    return "grid-cols-3";
  }, [variants.length]);

  if (loading) {
    return (
      <div className="border-border bg-muted/20 flex flex-col gap-3 border-b px-3 py-4">
        <StudioSectionLabel meta="generating…">Variants</StudioSectionLabel>
        <div className="flex items-center justify-center gap-2 py-6">
          <RefreshCw className="text-muted-foreground h-4 w-4 animate-spin" />
          <span className="font-body text-muted-foreground text-[11px]">
            Solving 3 alternate layouts…
          </span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="border-destructive/30 bg-destructive/5 flex flex-col gap-2 border-b px-3 py-3">
        <div className="flex items-start gap-2">
          <AlertCircle className="text-destructive mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="flex-1">
            <p className="font-body text-destructive text-[11px] leading-tight">
              {error}
            </p>
            <button
              onClick={onDismiss}
              className="font-ui text-destructive/70 hover:text-destructive mt-1 text-[10px] uppercase tracking-wider"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (variants.length === 0) return null;

  return (
    <div className="border-border bg-muted/20 flex flex-col gap-2 border-b px-3 py-3">
      <div className="flex items-center justify-between">
        <StudioSectionLabel meta={`${variants.length} option${variants.length === 1 ? "" : "s"}`}>
          Variants
        </StudioSectionLabel>
        <div className="flex gap-1">
          {onCompareAll && variants.length >= 2 && (
            <button
              onClick={onCompareAll}
              aria-label="Compare all variants"
              className="border-accent hover:bg-accent/10 text-accent font-ui border px-1.5 py-0.5 text-[9px] uppercase tracking-wider"
            >
              Compare
            </button>
          )}
          {onMix && variants.length === 2 && (
            <button
              onClick={() => {
                // Default mix: keep alternating pieces from A, rest from B.
                // Users with finer control can pick variants first then mix.
                const keepFromA = variants[0].scene.pieces
                  .filter((_, i) => i % 2 === 0)
                  .map((p) => p.id);
                onMix(variants[0], variants[1], keepFromA);
              }}
              aria-label="Mix variants A and B"
              title="Create a hybrid: alternating pieces from each variant"
              className="border-accent hover:bg-accent/10 text-accent font-ui border px-1.5 py-0.5 text-[9px] uppercase tracking-wider"
            >
              Mix A+B
            </button>
          )}
          <button
            onClick={onRegenerate}
            aria-label="Regenerate variants"
            className="border-border hover:border-accent hover:bg-accent/5 font-ui border px-1.5 py-0.5 text-[9px] uppercase tracking-wider"
          >
            <RefreshCw className="h-2.5 w-2.5" />
          </button>
          <button
            onClick={onDismiss}
            aria-label="Dismiss variants"
            className="border-border hover:border-border text-muted-foreground hover:text-foreground font-ui border px-1.5 py-0.5 text-[9px] uppercase tracking-wider"
          >
            ×
          </button>
        </div>
      </div>

      <p className="font-body text-muted-foreground text-[10px] italic leading-tight">
        Same pieces, different arrangements. Click any to apply.
      </p>

      <div className={cn("grid gap-1.5", gridColsClass)}>
        {variants.map((variant, idx) => (
          <VariantThumbnail
            key={variant.seed}
            variant={variant}
            index={idx}
            onPick={() => onPickVariant(variant)}
          />
        ))}
      </div>

      {warnings.length > 0 && (
        <p className="font-body text-muted-foreground text-[9px] italic">
          {warnings.length} variant{warnings.length === 1 ? "" : "s"} failed
          silently
        </p>
      )}
    </div>
  );
}

// ======================================================================
// Thumbnail
// ======================================================================

function VariantThumbnail({
  variant,
  index,
  onPick,
}: {
  variant: Variant;
  index: number;
  onPick: () => void;
}) {
  const { room, pieces } = variant.scene;
  const roomW = room.width_m;
  const roomD = room.depth_m;

  // Derive an aspect-ratio-matched SVG viewBox. Scale everything to a
  // 100×100 virtual canvas; the containing div handles real sizing.
  const scale = 100 / Math.max(roomW, roomD);
  const svgW = roomW * scale;
  const svgD = roomD * scale;

  return (
    <button
      type="button"
      onClick={onPick}
      className="group border-border hover:border-accent focus:border-accent bg-card relative flex flex-col overflow-hidden border transition-colors"
    >
      {/* SVG top-down plan */}
      <svg
        viewBox={`0 0 ${svgW} ${svgD}`}
        preserveAspectRatio="xMidYMid meet"
        className="block h-20 w-full"
      >
        {/* Room floor */}
        <rect
          x={0}
          y={0}
          width={svgW}
          height={svgD}
          fill="#f4ede0"
          stroke="#d4c8b0"
          strokeWidth={0.3}
        />
        {/* Pieces */}
        {pieces.map((p) => {
          const pw = p.dimensions.length * scale;
          const pd = p.dimensions.width * scale;
          const px = p.position.x * scale - pw / 2;
          // SVG y axis flipped from room y (room origin at south wall)
          const py = svgD - p.position.y * scale - pd / 2;
          const fill = CATEGORY_COLOR[p.category] ?? "#888";
          return (
            <rect
              key={p.id}
              x={px}
              y={py}
              width={pw}
              height={pd}
              fill={fill}
              opacity={0.85}
              stroke="#3d2e20"
              strokeWidth={0.2}
            />
          );
        })}
      </svg>

      {/* Badge row */}
      <div className="bg-card border-border flex items-center justify-between border-t px-1.5 py-0.5">
        <span className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
          {index + 1}
        </span>
        {typeof variant.score === "number" && (
          <span className="font-ui text-muted-foreground text-[9px] tabular-nums">
            {variant.score.toFixed(0)}
          </span>
        )}
      </div>

      {/* Hover overlay */}
      <div className="bg-accent/10 pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100 group-focus:opacity-100">
        <div className="bg-accent text-accent-foreground font-ui flex items-center gap-1 px-1.5 py-0.5 text-[9px] uppercase tracking-wider">
          <Check className="h-2.5 w-2.5" />
          Apply
        </div>
      </div>
    </button>
  );
}
