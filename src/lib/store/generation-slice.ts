import type { StoreState } from "./use-store";

export type GenerationStatus =
  | "idle"
  | "starting"
  | "intent"
  | "style"
  | "layout"
  | "meshing"
  | "complete"
  | "error";

export interface GenerationVariant {
  id: string;           // unique id
  seed: number;         // backend seed
  thumbnailColor: string; // for quick UI diff
  sceneSnapshot: unknown; // AssembledScene (kept as-is to avoid circular types)
  score: number | null;
}

export interface GenerationSlice {
  generationStatus: GenerationStatus;
  generationStage: string;       // human-readable stage text
  generationError: string | null;
  currentPrompt: string;
  activeVariantId: string | null;
  variants: GenerationVariant[];

  setGenerationStatus: (s: GenerationStatus) => void;
  setGenerationStage: (s: string) => void;
  setGenerationError: (e: string | null) => void;
  setCurrentPrompt: (p: string) => void;
  setActiveVariantId: (id: string | null) => void;
  setVariants: (v: GenerationVariant[]) => void;
  addVariant: (v: GenerationVariant) => void;
  resetGeneration: () => void;
}

type Set = (
  p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)
) => void;
type Get = () => StoreState;

export const createGenerationSlice = (
  set: Set,
  _get: Get
): GenerationSlice => ({
  generationStatus: "idle",
  generationStage: "",
  generationError: null,
  currentPrompt: "",
  activeVariantId: null,
  variants: [],

  setGenerationStatus: (s) => set({ generationStatus: s }),
  setGenerationStage: (s) => set({ generationStage: s }),
  setGenerationError: (e) => set({ generationError: e }),
  setCurrentPrompt: (p) => set({ currentPrompt: p }),
  setActiveVariantId: (id) => set({ activeVariantId: id }),
  setVariants: (v) => set({ variants: v }),
  addVariant: (v) =>
    set((s) => ({ variants: [...s.variants, v] })),
  resetGeneration: () =>
    set({
      generationStatus: "idle",
      generationStage: "",
      generationError: null,
      activeVariantId: null,
      variants: [],
    }),
});
