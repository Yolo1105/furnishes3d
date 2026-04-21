/**
 * useWhatIf — run hypothetical change analysis against a scene.
 *
 * Wraps /api/what-if/[action]. Users pick a change type (add/remove/replace)
 * and a target, the hook fires the analyzer, and returns:
 *
 *   - can_fit / feasible       — does it work at all?
 *   - score_before, score_after — layout score impact
 *   - cascading_changes        — what else would need to move
 *   - recommendation           — human-readable guidance
 *
 * Preview-only; does not mutate the scene. Caller decides whether to apply.
 */

"use client";

import { useCallback, useState } from "react";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

export type WhatIfKind = "add" | "remove" | "replace";

export type WhatIfAnalysis = {
  can_fit?: boolean;
  feasible?: boolean;
  fits_in_place?: boolean;
  score_before?: number;
  score_after?: number;
  estimated_score_change?: number;
  recommendation?: string;
  cascading_changes_required?: Array<Record<string, unknown>>;
  minimum_changes_required?: Array<Record<string, unknown>>;
  conflicts?: Array<Record<string, unknown>>;
  impact_on_scores?: Record<string, number>;
  freed_space?: Record<string, number>;
  opportunities?: string[];
  [key: string]: unknown;
};

type AddParams = {
  category: string;
  length: number;
  width: number;
  height?: number;
};

type ReplaceParams = {
  pieceId: string;
  category: string;
  length: number;
  width: number;
  height?: number;
};

export function useWhatIf() {
  const [kind, setKind] = useState<WhatIfKind | null>(null);
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<WhatIfAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAdd = useCallback(
    async (scene: AssembledScene, piece: AddParams) => {
      setKind("add");
      setLoading(true);
      setAnalysis(null);
      setError(null);
      try {
        const res = await fetch("/api/director/what-if/add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scene,
            new_piece: {
              id: `whatif_${piece.category}`,
              category: piece.category,
              description: piece.category,
              user_requested: true,
              dimensions_hint: {
                length: piece.length,
                width: piece.width,
                height: piece.height ?? 0.8,
              },
            },
          }),
        });
        const data = (await res.json()) as {
          analysis?: WhatIfAnalysis;
          error?: string;
        };
        if (!res.ok || data.error) {
          setError(data.error ?? `Request failed (${res.status})`);
          return;
        }
        setAnalysis(data.analysis ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Analysis failed");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const runRemove = useCallback(
    async (scene: AssembledScene, pieceId: string) => {
      setKind("remove");
      setLoading(true);
      setAnalysis(null);
      setError(null);
      try {
        const res = await fetch("/api/director/what-if/remove", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scene, piece_id: pieceId }),
        });
        const data = (await res.json()) as {
          analysis?: WhatIfAnalysis;
          error?: string;
        };
        if (!res.ok || data.error) {
          setError(data.error ?? `Request failed (${res.status})`);
          return;
        }
        setAnalysis(data.analysis ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Analysis failed");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const runReplace = useCallback(
    async (scene: AssembledScene, params: ReplaceParams) => {
      setKind("replace");
      setLoading(true);
      setAnalysis(null);
      setError(null);
      try {
        const res = await fetch("/api/director/what-if/replace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scene,
            piece_id: params.pieceId,
            new_piece: {
              id: `whatif_replace_${params.category}`,
              category: params.category,
              description: params.category,
              user_requested: true,
              dimensions_hint: {
                length: params.length,
                width: params.width,
                height: params.height ?? 0.8,
              },
            },
          }),
        });
        const data = (await res.json()) as {
          analysis?: WhatIfAnalysis;
          error?: string;
        };
        if (!res.ok || data.error) {
          setError(data.error ?? `Request failed (${res.status})`);
          return;
        }
        setAnalysis(data.analysis ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Analysis failed");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const clear = useCallback(() => {
    setKind(null);
    setAnalysis(null);
    setError(null);
  }, []);

  return { kind, loading, analysis, error, runAdd, runRemove, runReplace, clear };
}
