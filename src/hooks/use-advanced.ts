/**
 * useAdvanced — client hook for Turn 6 advanced endpoints.
 *
 * Wraps fetch calls to /api/advanced/* with:
 *   - loading state per action
 *   - error surface
 *   - automatic scene payload construction from the store
 *
 * Used by ExplainPanel, ImprovePanel, RefineInput, etc.
 */

"use client";

import { useCallback, useState } from "react";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import type { AssembledScene, PlacedPiece } from "@/lib/director/rd-native-schema";

async function callAdvanced<T>(endpoint: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/advanced/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(
      `${endpoint} failed (${response.status}): ${detail.slice(0, 300)}`
    );
  }
  return response.json();
}

export type ExplanationResult = {
  summary: string;
  per_piece: Record<string, string>;
  rules_applied: string[];
};

export type ImprovementResult = {
  issues: { severity: string; description: string; piece_id?: string }[];
  suggestions: { description: string; effort: string; est_improvement: number }[];
};

export type HarmonizeResult = {
  corrections: {
    piece_id: string;
    current_lab: number[];
    target_lab: number[];
    delta_e_2000: number;
    suggested_tint_hex: string;
    tint_strength: number;
  }[];
  overall_harmony_score: number;
};

export function useAdvanced() {
  const scene = useDirectorSceneStore((s) => s.scene);
  const sessionId = useDirectorSceneStore((s) => s.sessionId);
  const replaceScene = useDirectorSceneStore((s) => s.replaceScene);

  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const setBusyFor = (key: string, v: boolean) =>
    setBusy((prev) => ({ ...prev, [key]: v }));

  const explain = useCallback(async (): Promise<ExplanationResult | null> => {
    if (!scene) return null;
    setBusyFor("explain", true);
    setError(null);
    try {
      return await callAdvanced<ExplanationResult>("explain", { scene });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusyFor("explain", false);
    }
  }, [scene]);

  const improve = useCallback(async (): Promise<ImprovementResult | null> => {
    if (!scene) return null;
    setBusyFor("improve", true);
    setError(null);
    try {
      return await callAdvanced<ImprovementResult>("improve", { scene });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusyFor("improve", false);
    }
  }, [scene]);

  const refineV2 = useCallback(
    async (instruction: string): Promise<boolean> => {
      if (!scene || !sessionId) return false;
      setBusyFor("refine", true);
      setError(null);
      try {
        const result = await callAdvanced<{
          scene: AssembledScene;
          changes_made: string[];
          warnings: string[];
        }>("refine/v2", {
          session_id: sessionId,
          current_scene: scene,
          instruction,
        });
        if (result.scene) {
          replaceScene(result.scene);
        }
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setBusyFor("refine", false);
      }
    },
    [scene, sessionId, replaceScene]
  );

  const harmonize = useCallback(async (): Promise<HarmonizeResult | null> => {
    if (!scene) return null;
    setBusyFor("harmonize", true);
    setError(null);
    try {
      const palette = [
        scene.style.palette.walls,
        scene.style.palette.accent,
      ];
      if (scene.style.palette.floor_tint) {
        palette.push(scene.style.palette.floor_tint);
      }
      return await callAdvanced<HarmonizeResult>("color-harmonize", {
        pieces: scene.pieces,
        target_palette: palette,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusyFor("harmonize", false);
    }
  }, [scene]);

  return {
    explain,
    improve,
    refineV2,
    harmonize,
    busy,
    error,
    clearError: () => setError(null),
  };
}
