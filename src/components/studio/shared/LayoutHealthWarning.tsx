/**
 * LayoutHealthWarning — auto-critic lite (Turn 25).
 *
 * The full auto-critic loop (spec'd in P2 #12) would re-run GPT-4V after
 * every generation, parse fixes, and auto-apply high-confidence ones.
 * That's risky — wrong fixes degrade the layout and the user has no
 * signal it's been changed.
 *
 * This is the conservative alternative: a passive, non-blocking warning
 * banner that reads the existing `layout_score` from the scene and, if
 * it's below a threshold, shows:
 *
 *    ⚠ This layout scored {N}/100. Try different arrangements?
 *                                          [Show variants] [Dismiss]
 *
 * No new API calls. No auto-mutation. Purely a UX nudge that either
 * opens the VariantGrid (cheap, same-pieces-different-layout) or the
 * manual /design/critique flow.
 *
 * Thresholds are deliberately gentle — we want to surface real quality
 * issues without being naggy. The scoring is 0-100 from v2's
 * LayoutEvaluator; below 50 = genuine issues, 50-65 = marginal,
 * 65+ = good enough to stay silent.
 */

"use client";

import { useMemo } from "react";
import { AlertTriangle } from "lucide-react";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

type Props = {
  scene: AssembledScene | null;
  onShowVariants: () => void;
  onDismiss: () => void;
  dismissed?: boolean;
};

// Tuned empirically against v2's LayoutEvaluator output on typical scenes:
//   <45 : genuinely bad
//   45-60: marginal
//   >60  : fine, don't bother the user
const POOR_SCORE_THRESHOLD = 60;

export function LayoutHealthWarning({
  scene,
  onShowVariants,
  onDismiss,
  dismissed = false,
}: Props) {
  const assessment = useMemo(() => {
    if (!scene || dismissed) return null;
    const score = scene.layout_score;
    if (typeof score !== "number") return null;
    if (score >= POOR_SCORE_THRESHOLD) return null;

    // Tier the message to match the score severity
    const severity = score < 45 ? "poor" : "marginal";
    const message =
      severity === "poor"
        ? `This layout scored ${Math.round(score)}/100 — has clearance or flow issues.`
        : `Layout scored ${Math.round(score)}/100 — could be better.`;
    return { severity, message, score };
  }, [scene, dismissed]);

  if (!assessment) return null;

  return (
    <div
      className="border-border bg-muted/30 flex items-start gap-2 border-b px-3 py-2"
      role="status"
      aria-live="polite"
    >
      <AlertTriangle
        className={
          assessment.severity === "poor"
            ? "text-destructive mt-0.5 h-3.5 w-3.5 shrink-0"
            : "text-muted-foreground mt-0.5 h-3.5 w-3.5 shrink-0"
        }
      />
      <div className="flex-1">
        <p className="font-body text-foreground text-[11px] leading-tight">
          {assessment.message}
        </p>
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={onShowVariants}
            className="font-ui border-accent bg-accent/5 hover:bg-accent/10 text-accent border px-2 py-0.5 text-[9px] uppercase tracking-wider"
          >
            Show variants
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="font-ui text-muted-foreground hover:text-foreground text-[9px] uppercase tracking-wider"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}
