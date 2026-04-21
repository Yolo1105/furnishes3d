// Arrangements slice — holds generated candidates, the current
// selection, and generation status. Lives inside the isolated
// planner-store alongside UI flags and requirements.

import type { Candidate } from "@/lib/ai-planner/schema";

export type GenerationPhase =
  | "idle"
  | "translate"
  | "generate"
  | "validate"
  | "score"
  | "finalize"
  | "error";

/** A candidate augmented with server-computed score data. */
export interface ScoredCandidate extends Candidate {
  /** Overall score 0..100 recomputed after applying the moves. */
  overallScore: number;
  /** Per-dimension scores used in the breakdown. */
  dimensionScores: Array<{
    key: string;
    label: string;
    score: number;
    active: boolean;
  }>;
  /** Count of remaining warnings after applying the moves. */
  warningCount: number;
}

export interface ArrangementsState {
  candidates: ScoredCandidate[];
  selectedCandidateId: string | null;
  lastGeneratedAt: number | null;
  status: "idle" | "generating" | "error";
  phase: GenerationPhase;
  errorMessage: string | null;
}

export interface ArrangementsActions {
  setCandidates: (cs: ScoredCandidate[]) => void;
  setSelectedCandidate: (id: string | null) => void;
  setGenerationPhase: (p: GenerationPhase) => void;
  setGenerationError: (msg: string | null) => void;
  setGenerationStart: () => void;
  setGenerationComplete: () => void;
  clearCandidates: () => void;
}

export type ArrangementsSlice = ArrangementsState & ArrangementsActions;

const INITIAL: ArrangementsState = {
  candidates: [],
  selectedCandidateId: null,
  lastGeneratedAt: null,
  status: "idle",
  phase: "idle",
  errorMessage: null,
};

type Setter = (
  p:
    | Partial<ArrangementsSlice>
    | ((s: ArrangementsSlice) => Partial<ArrangementsSlice>),
) => void;

export function createArrangementsSlice(set: Setter): ArrangementsSlice {
  return {
    ...INITIAL,

    setCandidates: (cs) =>
      set({
        candidates: cs,
        lastGeneratedAt: Date.now(),
        selectedCandidateId: cs[0]?.id ?? null,
      }),
    setSelectedCandidate: (id) => set({ selectedCandidateId: id }),
    setGenerationPhase: (phase) => set({ phase }),
    setGenerationError: (msg) =>
      set({ status: "error", phase: "error", errorMessage: msg }),
    setGenerationStart: () =>
      set({
        status: "generating",
        phase: "translate",
        errorMessage: null,
      }),
    setGenerationComplete: () =>
      set({ status: "idle", phase: "idle", errorMessage: null }),
    clearCandidates: () => set({ ...INITIAL }),
  };
}
