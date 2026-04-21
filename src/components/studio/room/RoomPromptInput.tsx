/**
 * PromptInput — lives inside the StudioLeftRail.
 *
 * Uses Button, Textarea, SegmentedControl, StudioSectionLabel from the
 * ported furnishes_prod UI library.
 */

"use client";

import { useState } from "react";
import { ArrowRight, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { useDesignStream } from "@/hooks/use-design-stream";
import {
  Button,
  SegmentedControl,
  StudioSectionLabel,
  Textarea,
} from "@/components/studio-ui";

const EXAMPLE_PROMPTS = [
  {
    short: "Japanese bedroom",
    full: "A Japanese-style bedroom with a low platform bed, two nightstands, and natural light.",
  },
  {
    short: "Scandinavian living",
    full: "Scandinavian living room: sectional sofa, coffee table, floor lamp. Cozy whites and warm oak.",
  },
  {
    short: "Home office",
    full: "Minimalist home office with a desk, task chair, and a bookshelf. I work from home.",
  },
  {
    short: "Mid-century studio",
    full: "Mid-century modern studio, 5m x 6m. Sofa, TV stand, coffee table, armchair.",
  },
];

type QualityTier = "preview" | "hero";
type GenMode = "fast" | "quality";

export function PromptInput() {
  const prompt = useDirectorSceneStore((s) => s.prompt);
  const setPrompt = useDirectorSceneStore((s) => s.setPrompt);
  const phase = useDirectorSceneStore((s) => s.phase);
  const reset = useDirectorSceneStore((s) => s.reset);
  const { run, cancel, running } = useDesignStream();

  const [quality, setQuality] = useState<QualityTier>("preview");
  const [mode, setMode] = useState<GenMode>("fast");
  const isDisabled = running || prompt.trim().length < 5;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <StudioSectionLabel>Describe</StudioSectionLabel>
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="e.g. A cozy reading nook with a leather armchair, floor lamp, and small bookshelf…"
          rows={4}
          disabled={running}
          className="min-h-[96px]"
        />
      </div>

      <div className="flex flex-col gap-2">
        <StudioSectionLabel>Quality</StudioSectionLabel>
        <SegmentedControl<QualityTier>
          value={quality}
          onValueChange={setQuality}
          options={[
            { value: "preview", label: "Preview · ~5s/piece" },
            { value: "hero", label: "Hero · ~45s/piece" },
          ]}
          className="w-full"
        />
      </div>

      <div className="flex flex-col gap-2">
        <StudioSectionLabel meta={mode === "quality" ? "3 Claude calls" : "1 Claude call"}>
          Planning
        </StudioSectionLabel>
        <SegmentedControl<GenMode>
          value={mode}
          onValueChange={setMode}
          options={[
            { value: "fast", label: "Fast · merged plan" },
            { value: "quality", label: "Quality · 3-agent" },
          ]}
          className="w-full"
        />
        <p className="font-body text-muted-foreground text-[10px] italic leading-tight">
          Quality routes through Designer → Architect → Engineer for better-grounded layouts with relational metadata. Slower (~3×) and more tokens.
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Button
          onClick={() =>
            run(prompt, {
              previewOnly: quality === "preview",
              useMultiAgent: mode === "quality",
            })
          }
          disabled={isDisabled}
          variant="accent"
          className="flex-1"
        >
          {running ? "Generating…" : "Generate room"}
          {!running && <ArrowRight className="h-3.5 w-3.5" />}
        </Button>

        {running && (
          <Button
            onClick={cancel}
            variant="ghost"
            size="icon"
            aria-label="Cancel"
          >
            <X className="h-4 w-4" />
          </Button>
        )}

        {!running && phase !== "idle" && (
          <Button
            onClick={reset}
            variant="ghost"
            size="sm"
            aria-label="Reset"
          >
            Clear
          </Button>
        )}
      </div>

      {phase === "idle" && (
        <div className="pt-2">
          <StudioSectionLabel meta={`${EXAMPLE_PROMPTS.length}`}>
            Examples
          </StudioSectionLabel>
          <div className="flex flex-col gap-1">
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex.short}
                onClick={() => setPrompt(ex.full)}
                className={cn(
                  "font-body group flex items-center justify-between px-2 py-1.5 text-left text-xs transition-colors",
                  "hover:bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{ex.short}</span>
                <ArrowRight
                  className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100"
                  aria-hidden
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
