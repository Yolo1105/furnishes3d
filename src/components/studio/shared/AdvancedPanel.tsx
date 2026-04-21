/**
 * AdvancedPanel — surfaces Turn 6 capabilities (explain, improve, harmonize).
 *
 * Three tools, each a tile. Results render inline below. Uses the ported
 * furnishes_prod primitives for consistent look with the parent app.
 */

"use client";

import { useState } from "react";
import { cn } from "@/lib/utils/cn";
import { friendlyError } from "@/lib/utils/friendly-error";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import {
  useAdvanced,
  type ExplanationResult,
  type HarmonizeResult,
  type ImprovementResult,
} from "@/hooks/use-advanced";
import { Button, StudioSectionLabel } from "@/components/studio-ui";

export function AdvancedPanel() {
  const scene = useDirectorSceneStore((s) => s.scene);
  const phase = useDirectorSceneStore((s) => s.phase);
  const { explain, improve, harmonize, busy, error, clearError } =
    useAdvanced();

  const [explanation, setExplanation] = useState<ExplanationResult | null>(null);
  const [improvement, setImprovement] = useState<ImprovementResult | null>(null);
  const [harmony, setHarmony] = useState<HarmonizeResult | null>(null);

  if (!scene || phase !== "ready") return null;

  async function runExplain() {
    const r = await explain();
    if (r) setExplanation(r);
  }
  async function runImprove() {
    const r = await improve();
    if (r) setImprovement(r);
  }
  async function runHarmonize() {
    const r = await harmonize();
    if (r) setHarmony(r);
  }

  return (
    <div className="border-border border-t px-3 py-3">
      <StudioSectionLabel>Analyze</StudioSectionLabel>

      <div className="grid grid-cols-3 gap-1.5">
        <AnalyzeTile
          label="Why?"
          hint="explain layout"
          busy={busy.explain}
          onClick={runExplain}
        />
        <AnalyzeTile
          label="Issues?"
          hint="find problems"
          busy={busy.improve}
          onClick={runImprove}
        />
        <AnalyzeTile
          label="Harmony"
          hint="color check"
          busy={busy.harmonize}
          onClick={runHarmonize}
        />
      </div>

      {error && (
        <div className="border-destructive/40 bg-destructive/5 text-destructive font-body mt-2 flex items-start justify-between gap-2 border px-2 py-1.5 text-xs">
          <span className="break-all">{friendlyError(error)}</span>
          <button onClick={clearError} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {explanation && (
        <ExplanationView
          result={explanation}
          onClose={() => setExplanation(null)}
        />
      )}
      {improvement && (
        <ImprovementView
          result={improvement}
          onClose={() => setImprovement(null)}
        />
      )}
      {harmony && (
        <HarmonyView result={harmony} onClose={() => setHarmony(null)} />
      )}
    </div>
  );
}

function AnalyzeTile({
  label,
  hint,
  busy,
  onClick,
}: {
  label: string;
  hint: string;
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className={cn(
        "border-border bg-muted/40 hover:border-accent hover:bg-accent/5 flex flex-col items-start gap-0.5 border p-2 transition-colors",
        "disabled:cursor-not-allowed disabled:opacity-50"
      )}
    >
      <span className="font-ui text-foreground text-xs font-medium">
        {busy ? "…" : label}
      </span>
      <span className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
        {hint}
      </span>
    </button>
  );
}

function ExplanationView({
  result,
  onClose,
}: {
  result: ExplanationResult;
  onClose: () => void;
}) {
  return (
    <ResultFrame title="Layout explanation" onClose={onClose}>
      <p className="font-body text-foreground/90 text-xs leading-relaxed">
        {result.summary}
      </p>
      {result.rules_applied.length > 0 && (
        <div className="mt-2">
          <StudioSectionLabel>Rules applied</StudioSectionLabel>
          <ul className="font-body text-muted-foreground flex flex-col gap-0.5 font-mono text-[11px]">
            {result.rules_applied.slice(0, 5).map((rule, i) => (
              <li key={i}>· {rule}</li>
            ))}
          </ul>
        </div>
      )}
    </ResultFrame>
  );
}

function ImprovementView({
  result,
  onClose,
}: {
  result: ImprovementResult;
  onClose: () => void;
}) {
  return (
    <ResultFrame title="Issues & suggestions" onClose={onClose}>
      {result.issues.length === 0 && result.suggestions.length === 0 && (
        <p className="font-body text-muted-foreground text-xs italic">
          No issues detected. This layout looks solid.
        </p>
      )}
      {result.issues.length > 0 && (
        <div>
          <StudioSectionLabel meta={`${result.issues.length}`}>
            Issues
          </StudioSectionLabel>
          <ul className="flex flex-col gap-1 text-xs">
            {result.issues.slice(0, 6).map((issue, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <SeverityDot severity={issue.severity} />
                <span className="font-body text-foreground/90">
                  {issue.description}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.suggestions.length > 0 && (
        <div className="mt-3">
          <StudioSectionLabel>Suggestions</StudioSectionLabel>
          <ul className="flex flex-col gap-1 text-xs">
            {result.suggestions.slice(0, 4).map((s, i) => (
              <li key={i} className="font-body text-foreground/90">
                <span>{s.description}</span>
                <span className="font-ui text-muted-foreground ml-1.5 text-[10px] uppercase tracking-wider">
                  {s.effort} effort
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </ResultFrame>
  );
}

function HarmonyView({
  result,
  onClose,
}: {
  result: HarmonizeResult;
  onClose: () => void;
}) {
  const score = Math.round(result.overall_harmony_score);
  const needsWork = result.corrections.filter(
    (c) => c.tint_strength > 0
  ).length;

  const barColor =
    score > 70
      ? "bg-accent"
      : score > 40
        ? "bg-[#d97706]"
        : "bg-destructive";

  return (
    <ResultFrame title="Color harmony" onClose={onClose}>
      <div className="flex items-center gap-3">
        <div className="font-display text-foreground text-3xl leading-none font-light">
          {score}
        </div>
        <div className="flex-1">
          <div className="bg-muted h-1 overflow-hidden">
            <div
              className={cn("h-full transition-[width]", barColor)}
              style={{ width: `${score}%` }}
            />
          </div>
          <div className="font-body text-muted-foreground mt-0.5 text-[10px]">
            {needsWork === 0
              ? "All pieces coordinate well"
              : `${needsWork} piece${needsWork > 1 ? "s" : ""} would benefit from tinting`}
          </div>
        </div>
      </div>

      {needsWork > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5">
          {result.corrections
            .filter((c) => c.tint_strength > 0)
            .slice(0, 4)
            .map((c) => (
              <li
                key={c.piece_id}
                className="flex items-center gap-1.5 font-mono text-[11px]"
              >
                <span
                  aria-hidden
                  className="border-border inline-block h-2.5 w-2.5 border"
                  style={{ backgroundColor: c.suggested_tint_hex }}
                />
                <span className="font-body text-muted-foreground">
                  {c.piece_id} · ΔE {c.delta_e_2000.toFixed(1)}
                </span>
              </li>
            ))}
        </ul>
      )}
    </ResultFrame>
  );
}

function ResultFrame({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="border-accent mt-3 border-l-2 pl-3">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-ui text-accent text-[10px] font-medium uppercase tracking-wider">
          {title}
        </span>
        <button
          onClick={onClose}
          aria-label="Close"
          className="font-body text-muted-foreground hover:text-foreground text-xs"
        >
          ✕
        </button>
      </div>
      {children}
    </div>
  );
}

function SeverityDot({ severity }: { severity: string }) {
  const lower = severity.toLowerCase();
  const color =
    lower.includes("high") || lower.includes("critical")
      ? "bg-destructive"
      : lower.includes("low")
        ? "bg-accent"
        : "bg-[#d97706]";
  return (
    <span
      aria-hidden
      className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", color)}
    />
  );
}
