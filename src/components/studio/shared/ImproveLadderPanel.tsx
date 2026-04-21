/**
 * ImproveLadderPanel — ranked improvement steps for the current layout.
 *
 * Fires /api/improve-ladder, renders each returned step as a row with:
 *   - Effort chip (trivial / easy / moderate / hard)
 *   - Score-after + improvement delta
 *   - Description
 *   - "Apply this step" per-row button that mutates the scene
 *
 * v2's ImprovementLadder is conservative — on well-formed layouts it
 * returns 0 steps (the "this is already good" signal). We render a
 * friendly "no improvements found" message in that case.
 */

"use client";

import { useCallback, useState } from "react";
import { Sparkles, Loader2, Check, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { friendlyError } from "@/lib/utils/friendly-error";
import { StudioSectionLabel } from "@/components/studio-ui";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

type LadderStep = {
  step_number: number;
  effort: "trivial" | "easy" | "moderate" | "hard";
  score_after: number;
  improvement: number;
  description: string;
  changes: Array<{
    piece_id?: string;
    action?: string;
    new_position?: { x?: number; y?: number; z?: number };
    new_rotation?: number;
    reason?: string;
  }>;
};

type Props = {
  scene: AssembledScene;
  onApplyStep?: (step: LadderStep) => void;
};

const EFFORT_COLORS: Record<string, string> = {
  trivial: "text-accent border-accent/40 bg-accent/5",
  easy: "text-foreground border-border bg-muted/40",
  moderate: "text-foreground/80 border-border bg-muted/60",
  hard: "text-muted-foreground border-border bg-muted/70",
};

export function ImproveLadderPanel({ scene, onApplyStep }: Props) {
  const [steps, setSteps] = useState<LadderStep[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedSteps, setAppliedSteps] = useState<Set<number>>(new Set());

  const fetchLadder = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAppliedSteps(new Set());
    try {
      const res = await fetch("/api/director/improve-ladder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene, max_steps: 5 }),
      });
      const data = (await res.json()) as {
        available?: boolean;
        steps?: LadderStep[];
        error?: string;
      };
      if (!res.ok || !data.available) {
        setError(data.error ?? `Request failed (${res.status})`);
        return;
      }
      setSteps(data.steps ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch steps");
    } finally {
      setLoading(false);
    }
  }, [scene]);

  return (
    <div className="border-border flex flex-col gap-2 border-b px-3 py-3">
      <StudioSectionLabel meta="layout quality" title="Shows a step-by-step ranked list of specific changes that would improve the layout score. Click a step to see details or apply it.">
        <span className="inline-flex items-center gap-1">
          <Sparkles className="h-2.5 w-2.5" />
          Suggest improvements
        </span>
      </StudioSectionLabel>

      {steps === null && !loading && (
        <button
          type="button"
          onClick={fetchLadder}
          className="font-ui border-accent hover:bg-accent/10 text-accent border px-2 py-1 text-[10px] uppercase tracking-wider"
        >
          Suggest improvements
        </button>
      )}

      {loading && (
        <div className="flex items-center gap-1.5 px-2 py-1.5">
          <Loader2 className="text-muted-foreground h-3 w-3 animate-spin" />
          <span className="font-body text-muted-foreground text-[10px]">
            Analyzing…
          </span>
        </div>
      )}

      {error && (
        <p className="font-body text-destructive text-[10px] italic">
          {friendlyError(error)}
        </p>
      )}

      {steps !== null && !loading && steps.length === 0 && (
        <p className="font-body text-muted-foreground text-[10px] italic">
          No improvements suggested — your layout looks good as-is.
        </p>
      )}

      {steps !== null && steps.length > 0 && (
        <div className="flex flex-col gap-1">
          {steps.map((step) => (
            <LadderStepRow
              key={step.step_number}
              step={step}
              applied={appliedSteps.has(step.step_number)}
              onApply={() => {
                if (onApplyStep) onApplyStep(step);
                setAppliedSteps(
                  (prev) => new Set([...prev, step.step_number])
                );
              }}
            />
          ))}
          <button
            type="button"
            onClick={fetchLadder}
            className="font-ui text-muted-foreground hover:text-foreground mt-1 self-end text-[9px] uppercase tracking-wider"
          >
            Refresh
          </button>
        </div>
      )}
    </div>
  );
}

function LadderStepRow({
  step,
  applied,
  onApply,
}: {
  step: LadderStep;
  applied: boolean;
  onApply: () => void;
}) {
  const effortClass = EFFORT_COLORS[step.effort] ?? EFFORT_COLORS.easy;
  return (
    <div className="border-border bg-muted/20 flex items-start gap-1.5 border px-2 py-1.5">
      <span
        className={cn(
          "font-ui mt-0.5 border px-1 py-0 text-[8px] uppercase tracking-wider",
          effortClass
        )}
      >
        {step.effort}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-body text-foreground text-[10px] leading-tight">
          {step.description}
        </p>
        <p className="font-ui text-muted-foreground mt-0.5 text-[9px] tabular-nums">
          <ChevronUp className="inline h-2 w-2 text-accent" />
          {step.score_after.toFixed(1)} (+{step.improvement.toFixed(1)})
        </p>
      </div>
      <button
        type="button"
        onClick={onApply}
        disabled={applied}
        className={cn(
          "font-ui mt-0.5 inline-flex items-center gap-0.5 border px-1.5 py-0.5 text-[8px] uppercase tracking-wider transition-colors",
          applied
            ? "border-accent bg-accent/10 text-accent cursor-default"
            : "border-border hover:border-accent hover:bg-accent/5 text-foreground"
        )}
      >
        {applied ? <Check className="h-2 w-2" /> : null}
        {applied ? "Applied" : "Apply"}
      </button>
    </div>
  );
}
