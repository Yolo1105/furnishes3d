"use client";

// Client-side orchestrator for arrangement generation.
//
// Walks the UI through the 5 named phases:
//   translate → generate → validate → score → finalize
//
// The actual AI call happens during "generate". Other phases are brief
// client-side work (context building, candidate validation, score
// calculation). The phase bar advances honestly: each phase is set
// right before its work runs.

import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import { buildPlannerContext } from "@/lib/ai-planner/buildContext";
import {
  validateCandidate,
  dedupeCandidates,
} from "@/lib/ai-planner/validateCandidate";
import type { Candidate } from "@/lib/ai-planner/schema";
import type { ScoredCandidate } from "@/lib/store/arrangements-slice";
import { computeScores } from "@/lib/scoring";
import { validate as validateHealth } from "@/lib/health/validator";
import type { FurnitureItem } from "@/lib/store/types";

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function applyMovesLocal(
  furniture: readonly FurnitureItem[],
  candidate: Candidate,
): FurnitureItem[] {
  const byId = new Map(candidate.moves.map((m) => [m.id, m]));
  return furniture.map((f) => {
    const m = byId.get(f.id);
    if (!m) return f;
    return {
      ...f,
      x: m.x,
      z: m.z,
      rotation: m.rotation ?? f.rotation,
    };
  });
}

export async function generateArrangements(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const planner = usePlannerStore.getState();
  const main = useStore.getState();

  // Basic guardrails
  if (planner.status === "generating") {
    return { ok: false, error: "Already generating" };
  }
  if (!main.apartmentRoot) {
    return { ok: false, error: "Scene not ready" };
  }
  const visible = main.furniture.filter((f) => f.visible && !f.isHidden);
  if (visible.length < 2) {
    return {
      ok: false,
      error: "Need at least 2 visible items to generate arrangements",
    };
  }

  planner.setGenerationStart();

  try {
    // ── Phase: translate ────────────────────────────────────────────
    planner.setGenerationPhase("translate");
    await pause(120); // let the UI render this phase
    const requirements = {
      presetName: planner.presetName,
      mustInclude: planner.mustInclude,
      optionalInclude: planner.optionalInclude,
      walkwayMinCm: planner.walkwayMinCm,
      doorClearance: planner.doorClearance,
      windowAccess: planner.windowAccess,
      bedAgainstWall: planner.bedAgainstWall,
      flowVsStorage: planner.flowVsStorage,
      opennessVsCozy: planner.opennessVsCozy,
    };
    const context = buildPlannerContext({
      furniture: main.furniture,
      openings: main.openings,
      roomMeta: main.roomMeta,
      requirements,
    });

    // ── Phase: generate ─────────────────────────────────────────────
    planner.setGenerationPhase("generate");
    const res = await fetch("/api/plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error ?? `Planner API error ${res.status}`);
    }
    const { candidates }: { candidates: Candidate[] } = await res.json();
    if (!Array.isArray(candidates) || candidates.length === 0) {
      throw new Error("No candidates returned");
    }

    // ── Phase: validate ─────────────────────────────────────────────
    planner.setGenerationPhase("validate");
    await pause(80);
    const validated: Candidate[] = [];
    for (const c of candidates) {
      const outcome = validateCandidate({
        candidate: c,
        furniture: main.furniture,
        walls: main.userWalls,
        openings: main.openings,
        roomMeta: main.roomMeta,
      });
      if (outcome.valid) validated.push(outcome.cleaned);
    }
    const deduped = dedupeCandidates(validated);
    if (deduped.length === 0) {
      throw new Error("All candidates failed validation");
    }

    // ── Phase: score ────────────────────────────────────────────────
    planner.setGenerationPhase("score");
    await pause(80);
    const scored: ScoredCandidate[] = deduped.map((c) => {
      const hypothetical = applyMovesLocal(main.furniture, c);
      const scores = computeScores({
        furniture: hypothetical,
        walls: main.userWalls,
        openings: main.openings,
        roomMeta: main.roomMeta,
        priorities: {
          flowVsStorage: requirements.flowVsStorage,
          opennessVsCozy: requirements.opennessVsCozy,
        },
      });
      const health = validateHealth({
        furniture: hypothetical,
        walls: main.userWalls,
        openings: main.openings,
        roomMeta: main.roomMeta,
        settings: {
          walkwayMinCm: requirements.walkwayMinCm,
          doorClearance: requirements.doorClearance,
          windowAccess: requirements.windowAccess,
          bedAgainstWall: requirements.bedAgainstWall,
        },
      });
      return {
        ...c,
        overallScore: scores.overall,
        dimensionScores: scores.dimensions.map((d) => ({
          key: d.key,
          label: d.label,
          score: d.score,
          active: d.active,
        })),
        warningCount: health.issues.filter(
          (i) => i.severity === "warning",
        ).length,
      };
    });

    // Sort by overall score descending so the best candidate surfaces first.
    scored.sort((a, b) => b.overallScore - a.overallScore);

    // ── Phase: finalize ─────────────────────────────────────────────
    planner.setGenerationPhase("finalize");
    await pause(120);
    planner.setCandidates(scored);
    planner.setGenerationComplete();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    planner.setGenerationError(message);
    return { ok: false, error: message };
  }
}

// ─── Apply a candidate (animated) ────────────────────────────────────

/** Lerp from each item's current position to the candidate's target
 *  position over `durationMs`. Uses the same fast drag path the gizmo
 *  uses — dragItemPosition mutates in place and moves the Three.js
 *  wrapper directly, avoiding a full array clone + overlap recompute
 *  per frame. One final commitDrag + rotation write runs at t=1 so
 *  React observes the change once (clean history entry on top of the
 *  snapshot pushed up front).
 *
 *  Single history snapshot is pushed up front so Undo reverts the
 *  whole apply in one step. */
export function applyCandidateAnimated(
  candidate: Candidate,
  durationMs = 700,
): void {
  const store = useStore.getState();
  store.pushSnapshot();

  const startTime = performance.now();
  const startById = new Map<
    string,
    { x: number; z: number; rotation: 0 | 90 | 180 | 270 }
  >();
  for (const m of candidate.moves) {
    const it = useStore.getState().furniture.find((f) => f.id === m.id);
    if (!it) continue;
    startById.set(m.id, { x: it.x, z: it.z, rotation: it.rotation });
  }

  // Ease in-out cubic
  const ease = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const tick = () => {
    const now = performance.now();
    const raw = Math.min(1, (now - startTime) / durationMs);
    const t = ease(raw);
    // Intermediate frames: use the fast drag path so the store doesn't
    // re-clone the furniture array or recompute overlaps.
    const { dragItemPosition } = useStore.getState();
    for (const m of candidate.moves) {
      const s = startById.get(m.id);
      if (!s) continue;
      const x = s.x + (m.x - s.x) * t;
      const z = s.z + (m.z - s.z) * t;
      dragItemPosition(m.id, x, z);
    }
    if (raw < 1) {
      requestAnimationFrame(tick);
    } else {
      // Final frame: commit positions via commitDrag so React sees the
      // change and overlap state recomputes once. Rotations too.
      const state = useStore.getState();
      for (const m of candidate.moves) {
        state.commitDrag(m.id);
        if (m.rotation !== undefined) {
          state.updateFurniture(m.id, { rotation: m.rotation });
        }
      }
    }
  };
  requestAnimationFrame(tick);
}
