/**
 * GenerateLeftPanel — left rail of the Generate tab.
 *
 * Stacked sections: Describe, Quality, Mesh models, Generate button.
 * Uses ported studio primitives so the look matches your furnishes_prod.
 */

"use client";

import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  Button,
  SegmentedControl,
  StudioSectionLabel,
  Textarea,
} from "@/components/studio-ui";
import {
  QUALITY_HINTS,
  QUALITY_LABELS,
  QUALITY_ORDER,
  type MeshModelId,
  type QualityTier,
} from "@/lib/studio/studio-types";
import { ModelPickerGrid } from "./ModelPickerGrid";

const PROMPT_EXAMPLES: string[] = [
  "Mid-century walnut lounge chair with cream bouclé upholstery, tapered legs",
  "Minimal white oak bookshelf, five shelves, matte finish",
  "Sculptural side table in cast bronze with a round glass top",
  "Compact L-shaped sectional in warm grey linen, low profile",
];

type Props = {
  prompt: string;
  onPromptChange: (v: string) => void;
  quality: QualityTier;
  onQualityChange: (q: QualityTier) => void;
  models: Set<MeshModelId>;
  onToggleModel: (m: MeshModelId) => void;
  running: boolean;
  hasCompletedRow: boolean;
  onRun: () => void;
  errorMessage: string | null;
  onClearError: () => void;
};

export function GenerateLeftPanel({
  prompt,
  onPromptChange,
  quality,
  onQualityChange,
  models,
  onToggleModel,
  running,
  hasCompletedRow,
  onRun,
  errorMessage,
  onClearError,
}: Props) {
  const canRun = !running && prompt.trim().length >= 3 && models.size > 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Describe */}
      <section>
        <StudioSectionLabel>Describe</StudioSectionLabel>
        <Textarea
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder="e.g. Mid-century walnut lounge chair with cream bouclé"
          rows={4}
          disabled={running}
          className="min-h-[88px]"
        />

        <div className="mt-2 flex flex-col gap-1">
          {PROMPT_EXAMPLES.map((ex) => (
            <button
              key={ex}
              onClick={() => onPromptChange(ex)}
              disabled={running}
              className={cn(
                "font-body group flex items-center justify-between gap-2 px-2 py-1 text-left text-[11px] transition-colors",
                "hover:bg-muted text-muted-foreground hover:text-foreground",
                running && "cursor-not-allowed opacity-50"
              )}
            >
              <span className="truncate">{ex}</span>
              <ArrowRight
                className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                aria-hidden
              />
            </button>
          ))}
        </div>
      </section>

      {/* Quality */}
      <section>
        <StudioSectionLabel>Quality</StudioSectionLabel>
        <SegmentedControl<QualityTier>
          value={quality}
          onValueChange={onQualityChange}
          options={QUALITY_ORDER.map((q) => ({
            value: q,
            label: QUALITY_LABELS[q],
          }))}
          className="w-full"
        />
        <p className="font-body text-muted-foreground mt-1.5 text-[10px] italic">
          {QUALITY_HINTS[quality]}
        </p>
      </section>

      {/* Mesh model picker */}
      <section>
        <StudioSectionLabel meta={`${models.size} selected`}>
          Mesh model
        </StudioSectionLabel>
        <ModelPickerGrid
          selected={models}
          onToggle={onToggleModel}
          disabled={running}
        />
      </section>

      {/* Error */}
      {errorMessage && (
        <div className="border-destructive/40 bg-destructive/5 text-destructive font-body flex items-start justify-between gap-2 border px-2 py-1.5 text-xs">
          <span className="break-all">{errorMessage}</span>
          <button onClick={onClearError} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* CTA */}
      <section>
        <Button
          type="button"
          variant="accent"
          onClick={onRun}
          disabled={!canRun}
          className="w-full"
        >
          {running ? "Generating…" : hasCompletedRow ? "Regenerate" : "Generate piece"}
          {!running && <ArrowRight className="h-3.5 w-3.5" />}
        </Button>
      </section>
    </div>
  );
}
