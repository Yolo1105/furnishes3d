/**
 * useVariants — client hook for generating N alternate layouts.
 *
 * Given the current scene, fires POST /api/variants which runs N parallel
 * /design/layout calls on the Python side with different seeds. Returns
 * typically 3-5 meaningfully different arrangements of the same furniture.
 *
 * The hook is intentionally simple: one async function, one loading
 * boolean, one error string, a list of results. No streaming — a grid
 * of 3-5 thumbnails appears all at once after ~2-3 seconds.
 *
 * Usage:
 *   const { variants, generate, loading, error, clear } = useVariants();
 *   <button onClick={() => generate(scene, 3)}>Generate variants</button>
 */

"use client";

import { useCallback, useState } from "react";
import type { AssembledScene, SceneGraph } from "@/lib/director/rd-native-schema";

export type Variant = {
  seed: number;
  scene: AssembledScene;
  score: number | null;
};

type VariantsResponse = {
  variants: Variant[];
  warnings?: string[];
  error?: string;
};

export function useVariants() {
  const [variants, setVariants] = useState<Variant[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const generate = useCallback(
    async (sceneGraph: SceneGraph, count: number = 3) => {
      setLoading(true);
      setError(null);
      setWarnings([]);
      try {
        const res = await fetch("/api/director/variants", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene_graph: sceneGraph, count }),
        });
        const data = (await res.json()) as VariantsResponse;
        if (!res.ok || data.error) {
          setError(data.error ?? `Request failed (${res.status})`);
          setVariants([]);
          return;
        }
        setVariants(data.variants ?? []);
        if (data.warnings?.length) {
          setWarnings(data.warnings);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to generate variants");
        setVariants([]);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const clear = useCallback(() => {
    setVariants([]);
    setError(null);
    setWarnings([]);
  }, []);

  return { variants, generate, loading, error, warnings, clear };
}
