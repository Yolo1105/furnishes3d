"use client";

/**
 * useDesignStream — orchestrates a generation run.
 *
 * When run() is called:
 *   1. Store state moves through: idle → starting → intent → style → layout → meshing → complete
 *   2. SSE events from /api/director/design-room update store progressively:
 *      - On "layout" event: sceneSource="room-director" and pieces populate
 *        (without GLB URLs yet — pieces render as colored boxes via
 *        FurnitureMeshes "isGenerated" path)
 *      - On "piece_ready" events: individual pieces get glb_url in meta
 *      - On "scene" event: final AssembledScene replaces everything cleanly
 *
 * The user sees the scene progressively fill in — first the layout skeleton,
 * then each piece becoming a real mesh as its GLB arrives.
 */

import { useCallback, useRef } from "react";
import { useStore } from "@/lib/store";
import { startDesignStream } from "@/lib/director/streaming";
import { assembledSceneToStudio } from "@/lib/director/adapter";
import type { AssembledScene } from "@/lib/director/schema";

export interface RunOptions {
  quality?: "preview" | "hero";
  planning?: "fast" | "quality";
}

export function useDesignStream() {
  const abortRef = useRef<AbortController | null>(null);

  const setFurniture = useStore((s) => s.setFurniture);
  const setRoomMeta = useStore((s) => s.setRoomMeta);
  const setUserWalls = useStore((s) => s.setUserWalls);
  const setOpenings = useStore((s) => s.setOpenings);
  const setSceneSource = useStore((s) => s.setSceneSource);

  const setStatus = useStore((s) => s.setGenerationStatus);
  const setStage = useStore((s) => s.setGenerationStage);
  const setError = useStore((s) => s.setGenerationError);
  const setCurrentPrompt = useStore((s) => s.setCurrentPrompt);
  const resetGeneration = useStore((s) => s.resetGeneration);

  const applyScene = useCallback(
    (scene: AssembledScene) => {
      const studio = assembledSceneToStudio(scene);
      setFurniture(studio.furniture);
      setRoomMeta(studio.roomMeta);
      setUserWalls(studio.walls);
      setOpenings(studio.openings);
      setSceneSource("room-director");
    },
    [setFurniture, setRoomMeta, setUserWalls, setOpenings, setSceneSource]
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const run = useCallback(
    async (prompt: string, opts: RunOptions = {}) => {
      cancel();
      resetGeneration();
      setCurrentPrompt(prompt);
      setStatus("starting");
      setStage("Initializing…");

      const abort = new AbortController();
      abortRef.current = abort;

      try {
        const stream = startDesignStream({
          prompt,
          quality: opts.quality ?? "preview",
          planning: opts.planning ?? "fast",
          signal: abort.signal,
        });

        for await (const event of stream) {
          switch (event.kind) {
            case "intent":
              setStatus("intent");
              setStage("Parsing intent…");
              break;
            case "style":
              setStatus("style");
              setStage(`Style: ${event.style.name}`);
              break;
            case "layout":
              setStatus("layout");
              setStage(`Placing ${event.pieces.length} pieces…`);
              // Partial scene: pieces without GLB URLs, wrapped in a scene shell
              applyScene({
                style: {
                  name: "loading",
                  palette: { walls: "#ffffff", accent: "#C4915A" },
                  materials: {},
                  mood: "neutral",
                  lighting: "neutral",
                  forbidden: [],
                },
                room: event.room,
                pieces: event.pieces,
                walls: [],
                openings: [],
                layout_score: null,
                score_breakdown: null,
              });
              break;
            case "piece_ready":
              setStatus("meshing");
              setStage(`Mesh: ${event.piece_id}`);
              // Update a single piece's meta.glbUrl
              useStore.setState((s) => ({
                furniture: s.furniture.map((f) =>
                  f.id === event.piece_id
                    ? {
                        ...f,
                        meta: {
                          ...(f.meta ?? {}),
                          glbUrl: event.glb_url,
                          previewGlbUrl: event.preview_glb_url,
                        },
                        catalogAssetId: `rd:${f.id}`,
                      }
                    : f
                ),
              }));
              break;
            case "scene":
              applyScene(event.scene);
              setStatus("complete");
              setStage("Done");
              break;
            case "error":
              setStatus("error");
              setError(event.message);
              return;
            case "progress":
              setStage(event.detail || event.stage);
              break;
          }
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setStatus("idle");
          return;
        }
        setStatus("error");
        setError(err instanceof Error ? err.message : "Stream failed");
      } finally {
        abortRef.current = null;
      }
    },
    [applyScene, cancel, resetGeneration, setCurrentPrompt, setError, setStage, setStatus]
  );

  return { run, cancel };
}
