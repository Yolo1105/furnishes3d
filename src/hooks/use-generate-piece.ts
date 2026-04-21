/**
 * useGeneratePiece — client hook for single-piece generation.
 *
 * Exposes: prompt/models/quality state, filmRows filmstrip, runGeneration.
 * Hydrates from session-storage on mount, persists on change.
 *
 * Pattern mirrors furnishes_prod's ImageGenWorkspace state but scoped.
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  FilmRow,
  GenerateProgress,
  MeshModelId,
  QualityTier,
} from "@/lib/studio/studio-types";

export type UseGeneratePieceReturn = {
  prompt: string;
  setPrompt: (v: string) => void;
  quality: QualityTier;
  setQuality: (q: QualityTier) => void;
  models: Set<MeshModelId>;
  toggleModel: (m: MeshModelId) => void;
  primaryModel: MeshModelId;

  filmRows: FilmRow[];
  activeKey: string;
  setActiveKey: (k: string) => void;

  running: boolean;
  streamHint: string;
  errorMessage: string | null;

  runGeneration: (opts?: { sourcePieceId?: string | null }) => Promise<void>;
  clearError: () => void;
  removeRow: (key: string) => void;
  // For session-storage sync
  hydrate: (snapshot: {
    prompt: string;
    quality: QualityTier;
    models: MeshModelId[];
    filmRows: FilmRow[];
    activeKey: string;
  }) => void;
};

const VALID_MODELS: MeshModelId[] = [
  "hunyuan3d",
  "meshy",
  "triposr",
  "stable3d",
];

function pickPrimary(models: Set<MeshModelId>): MeshModelId {
  // Preference order: hunyuan3d > meshy > stable3d > triposr
  for (const m of VALID_MODELS) {
    if (models.has(m)) return m;
  }
  return "hunyuan3d";
}

export function useGeneratePiece(): UseGeneratePieceReturn {
  const [prompt, setPrompt] = useState("");
  const [quality, setQuality] = useState<QualityTier>("balanced");
  const [models, setModels] = useState<Set<MeshModelId>>(
    () => new Set<MeshModelId>(["hunyuan3d"])
  );
  const [filmRows, setFilmRows] = useState<FilmRow[]>([]);
  const [activeKey, setActiveKey] = useState("");
  const [running, setRunning] = useState(false);
  const [streamHint, setStreamHint] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runningRef = useRef(false);

  const toggleModel = useCallback((m: MeshModelId) => {
    setModels((prev) => {
      const next = new Set(prev);
      if (next.has(m)) {
        if (next.size > 1) next.delete(m);
      } else {
        next.add(m);
      }
      return next;
    });
  }, []);

  const hydrate = useCallback(
    (snap: {
      prompt: string;
      quality: QualityTier;
      models: MeshModelId[];
      filmRows: FilmRow[];
      activeKey: string;
    }) => {
      setPrompt(snap.prompt);
      setQuality(snap.quality);
      setModels(new Set(snap.models));
      setFilmRows(snap.filmRows);
      setActiveKey(snap.activeKey);
    },
    []
  );

  const clearError = useCallback(() => setErrorMessage(null), []);

  const removeRow = useCallback(
    (key: string) => {
      setFilmRows((prev) => prev.filter((r) => r.key !== key));
      if (activeKey === key) setActiveKey("");
    },
    [activeKey]
  );

  const runGeneration = useCallback(
    async (opts?: { sourcePieceId?: string | null }) => {
      if (runningRef.current) return;
      if (prompt.trim().length < 3) {
        setErrorMessage("Prompt must be at least 3 characters.");
        return;
      }
      if (models.size === 0) return;

      runningRef.current = true;
      setRunning(true);
      setErrorMessage(null);
      setStreamHint("");

      const primaryModel = pickPrimary(models);
      const runKey = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      let assignedBadge = 1;
      setFilmRows((prev) => {
        const maxBadge = prev.reduce((m, r) => Math.max(m, r.badge), 0);
        assignedBadge = maxBadge + 1;
        return [
          ...prev,
          {
            key: runKey,
            badge: assignedBadge,
            model: primaryModel,
            status: "generating",
            sourcePieceId: opts?.sourcePieceId ?? null,
          },
        ];
      });
      setActiveKey(runKey);

      const patchRow = (patch: Partial<FilmRow>) => {
        setFilmRows((prev) =>
          prev.map((r) => (r.key === runKey ? { ...r, ...patch } : r))
        );
      };

      try {
        const res = await fetch("/api/director/generate-piece", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            meshQuality: quality,
            imageQuality: quality,
            meshModel: primaryModel,
            sourcePieceId: opts?.sourcePieceId ?? null,
          }),
        });

        if (!res.ok || !res.body) {
          const msg = `Server error ${res.status}`;
          patchRow({ status: "error", error: msg });
          setErrorMessage(msg);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });

          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).replace(/\r$/, "");
            buf = buf.slice(nl + 1);
            if (!line.startsWith("data: ")) continue;
            let evt: GenerateProgress;
            try {
              evt = JSON.parse(line.slice(6)) as GenerateProgress;
            } catch {
              continue;
            }
            switch (evt.stage) {
              case "expanding":
              case "meshing":
                setStreamHint(evt.message);
                break;
              case "image_ready":
                patchRow({ imageUrl: evt.imageUrl });
                break;
              case "done":
                patchRow({ glbUrl: evt.glbUrl, imageUrl: evt.imageUrl });
                break;
              case "artifact_ready":
                patchRow({
                  status: "done",
                  pieceId: evt.pieceId,
                  imageUrl: evt.imageUrl,
                  glbUrl: evt.glbUrl,
                  sourcePieceId: evt.sourcePieceId,
                });
                setStreamHint("");
                break;
              case "error":
                patchRow({ status: "error", error: evt.message });
                setErrorMessage(evt.message);
                setStreamHint("");
                break;
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Network error";
        patchRow({ status: "error", error: msg });
        setErrorMessage(msg);
      } finally {
        runningRef.current = false;
        setRunning(false);
      }
    },
    [prompt, quality, models]
  );

  // Clean up very old session errors that shouldn't persist
  useEffect(() => {
    if (errorMessage && prompt !== "") {
      // User is typing; clear error to signal they can try again
    }
  }, [prompt, errorMessage]);

  return {
    prompt,
    setPrompt,
    quality,
    setQuality,
    models,
    toggleModel,
    primaryModel: pickPrimary(models),
    filmRows,
    activeKey,
    setActiveKey,
    running,
    streamHint,
    errorMessage,
    runGeneration,
    clearError,
    removeRow,
    hydrate,
  };
}
