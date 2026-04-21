// Phase 10 — AI response schemas.
// The model returns JSON matching ResponseZ. Any deviation is rejected at
// the validation layer before touching the store.

import { z } from "zod";

export const MoveActionZ = z.object({
  type: z.literal("move"),
  id: z.string(),
  x: z.number(),
  z: z.number(),
});

export const RotateActionZ = z.object({
  type: z.literal("rotate"),
  id: z.string(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
});

export const DeleteActionZ = z.object({
  type: z.literal("delete"),
  id: z.string(),
});

export const DuplicateActionZ = z.object({
  type: z.literal("duplicate"),
  id: z.string(),
  offsetX: z.number().optional().default(0.3),
  offsetZ: z.number().optional().default(0.3),
});

export const SetVisibilityActionZ = z.object({
  type: z.literal("setVisibility"),
  id: z.string(),
  visible: z.boolean(),
});

export const ActionZ = z.discriminatedUnion("type", [
  MoveActionZ, RotateActionZ, DeleteActionZ, DuplicateActionZ, SetVisibilityActionZ,
]);

export const ResponseZ = z.object({
  reply: z.string().min(1).max(500),
  actions: z.array(ActionZ).max(20),
});

export type AIAction = z.infer<typeof ActionZ>;
export type AIResponse = z.infer<typeof ResponseZ>;
