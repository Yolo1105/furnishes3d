// Multi-candidate arrangement schema.
//
// Each PlanResponse contains between 1 and 6 candidates. Each candidate
// is a set of moves (no adds, deletes, or rotations in v1 — we constrain
// the problem so we can reliably validate and animate the result).
//
// The AI's self-reported "score" is advisory only; we rescore every
// candidate server-side using the same deterministic scorer the Health
// tab uses, so the UI can trust the numbers it shows.

import { z } from "zod";

export const CandidateMoveZ = z.object({
  id: z.string(),
  x: z.number().finite(),
  z: z.number().finite(),
  rotation: z
    .union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)])
    .optional(),
});

export const PerItemReasonZ = z.object({
  itemId: z.string(),
  reasons: z.array(z.string().max(200)).max(4),
});

export const CandidateZ = z.object({
  id: z.string().max(40),
  /** Short human name or tagline, e.g. "Flow-first", "Storage-heavy". */
  name: z.string().max(60),
  /** One-sentence rationale for the whole arrangement. */
  rationale: z.string().min(1).max(280),
  /** 1-3 controlled-vocabulary tags chosen by the AI. */
  tags: z.array(z.string().max(30)).max(4),
  /** Moves to apply. Items not included stay in place. */
  moves: z.array(CandidateMoveZ).max(50),
  /** Optional per-item explanations (consumed by the Explain tab). */
  perItemReasoning: z.array(PerItemReasonZ).max(20).optional(),
  /** Optional "tradeoffs of this candidate" sentence. */
  whyNot: z.string().max(200).optional(),
});

export const PlanResponseZ = z.object({
  candidates: z.array(CandidateZ).min(1).max(6),
});

export type Candidate = z.infer<typeof CandidateZ>;
export type CandidateMove = z.infer<typeof CandidateMoveZ>;
export type PerItemReason = z.infer<typeof PerItemReasonZ>;
export type PlanResponse = z.infer<typeof PlanResponseZ>;
