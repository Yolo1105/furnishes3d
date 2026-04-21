import type { AiPendingPlan, AiChatMessage } from "./types";
import type { StoreState } from "./use-store";

export interface AiSlice {
  aiPanelOpen: boolean;
  aiChatMessages: AiChatMessage[];
  aiPendingPlan: AiPendingPlan | null;
  aiHighlights: string[];
  setAiPanelOpen: (v: boolean) => void;
  pushChatMessage: (m: AiChatMessage) => void;
  setPendingPlan: (p: AiPendingPlan | null) => void;
  setAiHighlights: (ids: string[]) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createAiSlice = (set: Set, _get: Get): AiSlice => ({
  aiPanelOpen: false,
  aiChatMessages: [],
  aiPendingPlan: null,
  aiHighlights: [],
  setAiPanelOpen: (v) => set({ aiPanelOpen: v }),
  pushChatMessage: (m) => set((s) => ({ aiChatMessages: [...s.aiChatMessages, m] })),
  setPendingPlan: (p) => set({ aiPendingPlan: p }),
  setAiHighlights: (ids) => set({ aiHighlights: ids }),
});
