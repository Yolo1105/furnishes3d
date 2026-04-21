/**
 * useHistory — undo/redo state management for the Studio.
 *
 * Wraps the /api/history/* proxy. Tracks can_undo/can_redo flags, and
 * keeps a list of recent versions for the history dropdown. Users call:
 *
 *   const { saveVersion, undo, redo, history, canUndo, canRedo } = useHistory();
 *
 * `saveVersion` is meant to fire automatically after meaningful edits
 * (pick a variant, apply tints, drag a piece, accept a mix). It's
 * fire-and-forget — the UI doesn't block on the network call.
 *
 * `undo` and `redo` are user-triggered. They call the Python service,
 * get back the target scene, and replace the store. The caller supplies
 * the `replaceScene` action so the hook doesn't have to import the store.
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

export type HistoryVersion = {
  version_id: number;
  timestamp?: string;
  trigger?: string;
  name?: string | null;
};

type Props = {
  sessionId: string | null;
  replaceScene: (scene: AssembledScene) => void;
};

export function useHistory({ sessionId, replaceScene }: Props) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [history, setHistory] = useState<HistoryVersion[]>([]);
  const [busy, setBusy] = useState<"save" | "undo" | "redo" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Throttle successive saves — if the user drags a piece, we get many
  // "save" calls in quick succession. Coalesce with a 500ms debounce.
  const pendingSaveRef = useRef<{
    scene: AssembledScene;
    trigger: string;
    name?: string;
  } | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshHistory = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(
        `/api/history/list?session_id=${encodeURIComponent(sessionId)}`
      );
      const data = (await res.json()) as {
        available?: boolean;
        versions?: HistoryVersion[];
        can_undo?: boolean;
        can_redo?: boolean;
      };
      if (data.available) {
        setHistory(data.versions ?? []);
        setCanUndo(!!data.can_undo);
        setCanRedo(!!data.can_redo);
      }
    } catch {
      // Silent — history is a nicety, not critical
    }
  }, [sessionId]);

  // Poll history once when session is ready
  useEffect(() => {
    if (sessionId) refreshHistory();
  }, [sessionId, refreshHistory]);

  const doSave = useCallback(async () => {
    const pending = pendingSaveRef.current;
    if (!pending || !sessionId) return;
    pendingSaveRef.current = null;
    setBusy("save");
    try {
      await fetch("/api/director/history/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          scene: pending.scene,
          trigger: pending.trigger,
          name: pending.name,
        }),
      });
      await refreshHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(null);
    }
  }, [sessionId, refreshHistory]);

  const saveVersion = useCallback(
    (scene: AssembledScene, trigger: string, name?: string) => {
      if (!sessionId) return;
      pendingSaveRef.current = { scene, trigger, name };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(doSave, 500);
    },
    [sessionId, doSave]
  );

  const undo = useCallback(async () => {
    if (!sessionId || !canUndo) return;
    setBusy("undo");
    setError(null);
    try {
      const res = await fetch("/api/director/history/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const data = (await res.json()) as {
        undone?: boolean;
        scene?: AssembledScene;
        can_undo?: boolean;
        can_redo?: boolean;
        reason?: string;
      };
      if (data.undone && data.scene) {
        replaceScene(data.scene);
        setCanUndo(!!data.can_undo);
        setCanRedo(!!data.can_redo);
      } else if (data.reason) {
        setError(data.reason);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Undo failed");
    } finally {
      setBusy(null);
    }
  }, [sessionId, canUndo, replaceScene]);

  const redo = useCallback(async () => {
    if (!sessionId || !canRedo) return;
    setBusy("redo");
    setError(null);
    try {
      const res = await fetch("/api/director/history/redo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const data = (await res.json()) as {
        redone?: boolean;
        scene?: AssembledScene;
        can_undo?: boolean;
        can_redo?: boolean;
        reason?: string;
      };
      if (data.redone && data.scene) {
        replaceScene(data.scene);
        setCanUndo(!!data.can_undo);
        setCanRedo(!!data.can_redo);
      } else if (data.reason) {
        setError(data.reason);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Redo failed");
    } finally {
      setBusy(null);
    }
  }, [sessionId, canRedo, replaceScene]);

  const jumpTo = useCallback(
    async (versionId: number) => {
      if (!sessionId) return;
      setError(null);
      try {
        const res = await fetch(
          `/api/history/${versionId}?session_id=${encodeURIComponent(sessionId)}`
        );
        const data = (await res.json()) as {
          found?: boolean;
          scene?: AssembledScene;
        };
        if (data.found && data.scene) {
          replaceScene(data.scene);
          await refreshHistory();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Fetch failed");
      }
    },
    [sessionId, replaceScene, refreshHistory]
  );

  // Clean up pending save on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  return {
    saveVersion,
    undo,
    redo,
    jumpTo,
    history,
    canUndo,
    canRedo,
    busy,
    error,
    refresh: refreshHistory,
  };
}
