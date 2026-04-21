/**
 * StreamingStatus — live pipeline phase indicator and per-piece progress.
 *
 * Lives in the StudioLeftRail under PromptInput. Uses StudioSectionLabel
 * and custom progress bars with accent color.
 */

"use client";

import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import type { Phase } from "@/lib/store/director-scene-store";
import { cn } from "@/lib/utils/cn";
import { StudioSectionLabel } from "@/components/studio-ui";

type PhaseLabel = {
  phase: Phase;
  label: string;
  hint: string;
};

const PHASES: PhaseLabel[] = [
  { phase: "understanding", label: "Understanding", hint: "parsing your intent" },
  { phase: "arranging", label: "Arranging", hint: "placing pieces" },
  { phase: "rendering", label: "Rendering", hint: "generating 3D" },
  { phase: "ready", label: "Ready", hint: "scene complete" },
];

export function StreamingStatus() {
  const phase = useDirectorSceneStore((s) => s.phase);
  const scene = useDirectorSceneStore((s) => s.scene);
  const pieces = useDirectorSceneStore((s) => s.pieces);
  const startedAt = useDirectorSceneStore((s) => s.startedAt);
  const completedAt = useDirectorSceneStore((s) => s.completedAt);
  const errorMessage = useDirectorSceneStore((s) => s.errorMessage);

  if (phase === "idle") return null;

  const currentIdx = PHASES.findIndex((p) => p.phase === phase);
  const totalPieces = scene?.pieces.length ?? 0;
  const heroReady = Array.from(pieces.values()).filter(
    (p) => p.generation_status === "hero_ready"
  ).length;
  const previewReady = Array.from(pieces.values()).filter(
    (p) =>
      p.generation_status === "preview_ready" ||
      p.generation_status === "hero_ready"
  ).length;

  const elapsedSec =
    startedAt != null
      ? Math.floor(((completedAt ?? Date.now()) - startedAt) / 1000)
      : 0;

  return (
    <div className="flex flex-col gap-3">
      <StudioSectionLabel meta={`${elapsedSec}s`}>Progress</StudioSectionLabel>

      {/* Phase chain */}
      <ol className="flex flex-col gap-1.5">
        {PHASES.map((p, i) => {
          const active = i === currentIdx;
          const complete = i < currentIdx || phase === "ready";
          return (
            <li
              key={p.phase}
              className="font-body flex items-center gap-2 text-xs"
            >
              <span
                aria-hidden
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full transition-colors",
                  complete
                    ? "bg-accent"
                    : active
                      ? "bg-accent animate-pulse"
                      : "bg-border"
                )}
              />
              <span
                className={cn(
                  active
                    ? "text-foreground font-medium"
                    : complete
                      ? "text-muted-foreground"
                      : "text-muted-foreground/50"
                )}
              >
                {p.label}
              </span>
              <span className="text-muted-foreground/70 text-[10px]">
                {p.hint}
              </span>
            </li>
          );
        })}
      </ol>

      {/* Per-piece progress */}
      {totalPieces > 0 && (
        <div className="border-border border-t pt-3">
          <StudioSectionLabel
            meta={`${previewReady}/${totalPieces} previews · ${heroReady}/${totalPieces} hero`}
          >
            Pieces
          </StudioSectionLabel>

          <div className="flex flex-col gap-1.5">
            <ProgressBar label="Preview" done={previewReady} total={totalPieces} />
            <ProgressBar label="Hero" done={heroReady} total={totalPieces} />
          </div>
        </div>
      )}

      {errorMessage && (
        <div className="border-destructive/40 bg-destructive/5 text-destructive font-body border px-2 py-1.5 text-xs">
          {errorMessage}
        </div>
      )}
    </div>
  );
}

function ProgressBar({
  label,
  done,
  total,
}: {
  label: string;
  done: number;
  total: number;
}) {
  const pct = total > 0 ? (done / total) * 100 : 0;
  return (
    <div className="flex items-center gap-2">
      <span className="font-ui text-muted-foreground w-14 shrink-0 text-[10px] uppercase tracking-wider">
        {label}
      </span>
      <div className="bg-muted relative h-1 flex-1 overflow-hidden">
        <div
          className="bg-accent absolute inset-y-0 left-0 transition-[width] duration-300 ease-out"
          style={{ width: `${pct}%` }}
          aria-hidden
        />
      </div>
      <span className="font-body text-muted-foreground w-10 shrink-0 text-right text-[10px] tabular-nums">
        {done}/{total}
      </span>
    </div>
  );
}
