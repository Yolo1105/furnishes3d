/**
 * useDesignStream hook.
 *
 * Wraps the SSE parser and the scene store into a single imperative API:
 *   const { run, cancel, running } = useDesignStream();
 *   await run("A Japanese bedroom...");
 *
 * Handles AbortController for cancellation, error surfaces, and
 * connecting the SSE stream to the Zustand store.
 */

"use client";

import { useCallback, useRef, useState } from "react";
import { parseSSE } from "@/lib/utils/sse";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import type { StreamEvent } from "@/lib/director/rd-native-schema";

export type PipelineOptions = {
  previewOnly?: boolean;
  skipStyleAnchor?: boolean;
  useMultiAgent?: boolean;
};

export function useDesignStream() {
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const ingestEvent = useDirectorSceneStore((s) => s.ingestEvent);
  const startPipeline = useDirectorSceneStore((s) => s.startPipeline);

  const run = useCallback(
    async (prompt: string, options: PipelineOptions = {}) => {
      if (running) return;
      if (prompt.trim().length < 5) return;

      // Cancel any previous run
      abortRef.current?.abort();
      abortRef.current = new AbortController();

      startPipeline();
      setRunning(true);

      try {
        const response = await fetch("/api/director/design-room", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, ...options }),
          signal: abortRef.current.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error(
            `Pipeline failed to start: ${response.status} ${response.statusText}`
          );
        }

        for await (const event of parseSSE<StreamEvent>(response.body)) {
          if (abortRef.current?.signal.aborted) break;
          ingestEvent(event);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          // Expected on cancel
          return;
        }
        const message = err instanceof Error ? err.message : String(err);
        ingestEvent({
          type: "error",
          error: message,
          stage: "client",
        });
      } finally {
        setRunning(false);
      }
    },
    [running, ingestEvent, startPipeline]
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
  }, []);

  return { run, cancel, running };
}
