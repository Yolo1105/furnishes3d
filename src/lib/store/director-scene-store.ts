/**
 * Scene state store (Zustand).
 *
 * Single source of truth for the UI. Pipeline events mutate this store
 * as they arrive; components read from it and re-render.
 *
 * State shape:
 *   - phase: where we are in the pipeline (idle, generating, ready, error)
 *   - scene: the current AssembledScene (null until layout completes)
 *   - pieces: map of piece_id -> PlacedPiece (easier lookup than array)
 *   - selectedPieceId: what the edit panel targets
 *   - events: running log of pipeline events (for the status panel)
 *   - duration / progress counters
 *
 * Why not just useState?
 *   - Scene state lives across many components (viewer, list, edit panel)
 *     and prop-drilling gets painful fast.
 *   - SSE events need to update several fields atomically.
 *   - Persisting to localStorage later (Phase 2) is one-liner with zustand.
 */

import { create } from "zustand";
import type {
  AssembledScene,
  PlacedPiece,
  SceneGraph,
  StreamEvent,
} from "@/lib/director/rd-native-schema";

export type Phase =
  | "idle" // no generation in progress
  | "understanding" // intent parsing
  | "arranging" // layout solving
  | "rendering" // 3D generation in progress
  | "ready" // all assets loaded
  | "error";

type SceneStore = {
  // === Core state ===
  phase: Phase;
  prompt: string;

  /** Session ID for multi-turn refinement. Generated at startPipeline. */
  sessionId: string | null;

  /** The scene graph returned by /design/intent. Null until first run. */
  sceneGraph: SceneGraph | null;

  /** The placed scene from /design/layout. Null until layout completes. */
  scene: AssembledScene | null;

  /** Piece lookup by ID — keeps selected/highlighted state easy. */
  pieces: Map<string, PlacedPiece>;

  /** Which piece (if any) is currently selected in the 3D viewer. */
  selectedPieceId: string | null;

  /** Which piece is being hovered (for highlight feedback). */
  hoveredPieceId: string | null;

  // === Pipeline telemetry ===
  events: StreamEvent[];
  errorMessage: string | null;
  startedAt: number | null;
  completedAt: number | null;

  // === Actions ===
  setPrompt: (prompt: string) => void;
  startPipeline: () => void;
  ingestEvent: (event: StreamEvent) => void;
  selectPiece: (id: string | null) => void;
  hoverPiece: (id: string | null) => void;
  updatePiecePosition: (id: string, x: number, y: number) => void;
  replaceScene: (scene: AssembledScene) => void;
  removePiece: (id: string) => void;
  /** Apply color tints (Three.js RGB multipliers) to a set of pieces. */
  applyColorTints: (tints: Array<{ piece_id: string; tint_rgb: number[] }>) => void;
  /** Apply scale correction factors to a set of pieces. */
  applyScaleCorrections: (
    corrections: Array<{ piece_id: string; suggested_scale: number }>
  ) => void;
  /**
   * Called by PlacedPieceMesh each time it finishes sampling a piece's
   * dominant mesh color. The drift panel reads these via sampledColors.
   */
  reportSampledColor: (pieceId: string, hex: string) => void;
  /** Per-piece sampled colors — sourced from real mesh material traversal. */
  sampledColors: Record<string, string>;
  reset: () => void;
};

const initialState = {
  phase: "idle" as Phase,
  prompt: "",
  sessionId: null as string | null,
  sceneGraph: null,
  scene: null,
  pieces: new Map<string, PlacedPiece>(),
  selectedPieceId: null,
  hoveredPieceId: null,
  events: [],
  errorMessage: null,
  startedAt: null,
  completedAt: null,
  sampledColors: {} as Record<string, string>,
};

export const useDirectorSceneStore = create<SceneStore>((set, get) => ({
  ...initialState,

  setPrompt: (prompt) => set({ prompt }),

  startPipeline: () =>
    set({
      phase: "understanding",
      sessionId: `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      sceneGraph: null,
      scene: null,
      pieces: new Map(),
      events: [],
      errorMessage: null,
      startedAt: Date.now(),
      completedAt: null,
    }),

  ingestEvent: (event) => {
    // Always log the event
    set((state) => ({ events: [...state.events, event] }));

    // Phase transitions and state updates based on event type
    switch (event.type) {
      case "intent_started":
        set({ phase: "understanding" });
        break;

      case "intent_complete":
        set({ sceneGraph: event.scene_graph });
        break;

      case "layout_started":
        set({ phase: "arranging" });
        break;

      case "layout_complete": {
        const pieces = new Map<string, PlacedPiece>();
        for (const p of event.scene.pieces) {
          pieces.set(p.id, p);
        }
        set({ scene: event.scene, pieces, phase: "rendering" });
        break;
      }

      case "style_anchor_complete":
        // Attach to existing scene if we have one
        set((state) =>
          state.scene
            ? {
                scene: {
                  ...state.scene,
                  reference_image_url: event.reference_image_url,
                },
              }
            : {}
        );
        break;

      case "piece_preview_ready":
        updatePieceInStore(set, event.piece_id, {
          preview_glb_url: event.glb_url ?? null,
          generation_status: "preview_ready",
        });
        break;

      case "piece_hero_ready":
        updatePieceInStore(set, event.piece_id, {
          glb_url: event.glb_url ?? null,
          generation_status: "hero_ready",
        });
        break;

      case "piece_failed":
        updatePieceInStore(set, event.piece_id, {
          generation_status: "failed",
        });
        break;

      case "scene_complete":
        set({
          phase: "ready",
          completedAt: Date.now(),
          scene: event.scene,
        });
        break;

      case "error":
        set({
          phase: "error",
          errorMessage: event.error,
          completedAt: Date.now(),
        });
        break;
    }
  },

  selectPiece: (id) => set({ selectedPieceId: id }),
  hoverPiece: (id) => set({ hoveredPieceId: id }),

  updatePiecePosition: (id, x, y) => {
    const { pieces, scene } = get();
    const piece = pieces.get(id);
    if (!piece || !scene) return;

    const updated: PlacedPiece = {
      ...piece,
      position: { ...piece.position, x, y },
    };
    const newPieces = new Map(pieces);
    newPieces.set(id, updated);

    set({
      pieces: newPieces,
      scene: {
        ...scene,
        pieces: scene.pieces.map((p) => (p.id === id ? updated : p)),
      },
    });
  },

  removePiece: (id) => {
    const { pieces, scene, selectedPieceId } = get();
    if (!scene) return;

    const newPieces = new Map(pieces);
    newPieces.delete(id);

    set({
      pieces: newPieces,
      scene: {
        ...scene,
        pieces: scene.pieces.filter((p) => p.id !== id),
      },
      selectedPieceId: selectedPieceId === id ? null : selectedPieceId,
    });
  },

  replaceScene: (scene) => {
    const pieces = new Map<string, PlacedPiece>();
    for (const p of scene.pieces) pieces.set(p.id, p);
    set({ scene, pieces });
  },

  applyColorTints: (tints) => {
    const { pieces, scene } = get();
    if (!scene) return;
    const tintMap = new Map(tints.map((t) => [t.piece_id, t.tint_rgb]));
    const newPieces = new Map(pieces);
    for (const [id, piece] of pieces) {
      const tint = tintMap.get(id);
      if (!tint || tint.length !== 3) continue;
      newPieces.set(id, {
        ...piece,
        color_tint: [tint[0], tint[1], tint[2]] as [number, number, number],
      });
    }
    set({
      pieces: newPieces,
      scene: {
        ...scene,
        pieces: scene.pieces.map((p) => {
          const tint = tintMap.get(p.id);
          if (!tint || tint.length !== 3) return p;
          return {
            ...p,
            color_tint: [tint[0], tint[1], tint[2]] as [number, number, number],
          };
        }),
      },
    });
  },

  applyScaleCorrections: (corrections) => {
    const { pieces, scene } = get();
    if (!scene) return;
    const scaleMap = new Map(
      corrections.map((c) => [c.piece_id, c.suggested_scale])
    );
    const newPieces = new Map(pieces);
    for (const [id, piece] of pieces) {
      const s = scaleMap.get(id);
      if (typeof s !== "number") continue;
      newPieces.set(id, { ...piece, scale_correction: s });
    }
    set({
      pieces: newPieces,
      scene: {
        ...scene,
        pieces: scene.pieces.map((p) => {
          const s = scaleMap.get(p.id);
          if (typeof s !== "number") return p;
          return { ...p, scale_correction: s };
        }),
      },
    });
  },

  reportSampledColor: (pieceId, hex) => {
    // Gate updates to avoid infinite render loops: only set if new hex
    // differs from what we already have. Three.js emits the same color
    // on every frame once the mesh is loaded, and hex is cheap to compare.
    const current = get().sampledColors[pieceId];
    if (current === hex) return;
    set((s) => ({
      sampledColors: { ...s.sampledColors, [pieceId]: hex },
    }));
  },

  reset: () => set(initialState),
}));

/**
 * Helper: patch a single piece's fields without rebuilding the whole map.
 */
function updatePieceInStore(
  set: (fn: (state: SceneStore) => Partial<SceneStore>) => void,
  pieceId: string,
  patch: Partial<PlacedPiece>
) {
  set((state) => {
    const existing = state.pieces.get(pieceId);
    if (!existing) return {};
    const updated = { ...existing, ...patch };
    const newPieces = new Map(state.pieces);
    newPieces.set(pieceId, updated);
    return {
      pieces: newPieces,
      scene: state.scene
        ? {
            ...state.scene,
            pieces: state.scene.pieces.map((p) =>
              p.id === pieceId ? updated : p
            ),
          }
        : state.scene,
    };
  });
}
