"use client";

// Requirements persistence — localStorage keyed by the currently-open
// project id. Runs as a React effect inside the planner shell; zero
// changes to the main project schema or useAutoSave.
//
// Storage key pattern: `planner.requirements.v1.<projectId>`
// Stored payload: JSON serialisation of RequirementsState.

import { useEffect, useRef } from "react";
import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import type { RequirementsState } from "@/lib/store/requirements-slice";
import { DEFAULT_REQUIREMENTS } from "@/lib/store/requirements-slice";

const KEY_PREFIX = "planner.requirements.v1.";

function storageKey(projectId: string): string {
  return `${KEY_PREFIX}${projectId}`;
}

function readFromLocalStorage(projectId: string): RequirementsState | null {
  try {
    const raw = localStorage.getItem(storageKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Shallow validation — unknown fields dropped, missing ones get defaults.
    return {
      ...DEFAULT_REQUIREMENTS,
      ...parsed,
      mustInclude: {
        ...DEFAULT_REQUIREMENTS.mustInclude,
        ...(parsed?.mustInclude || {}),
      },
      optionalInclude: {
        ...DEFAULT_REQUIREMENTS.optionalInclude,
        ...(parsed?.optionalInclude || {}),
      },
    };
  } catch {
    return null;
  }
}

function writeToLocalStorage(projectId: string, r: RequirementsState) {
  try {
    localStorage.setItem(storageKey(projectId), JSON.stringify(r));
  } catch {
    // Quota exceeded, private mode, etc. Fine to ignore.
  }
}

/** Hook — keeps the planner-store's requirements in sync with
 *  localStorage for the currently-active project. Mount this once
 *  inside the planner shell. */
export function useRequirementsPersistence() {
  const currentProjectId = useStore((s) => s.currentProjectId);
  const hydrateRequirements = usePlannerStore((s) => s.hydrateRequirements);
  const resetRequirements = usePlannerStore((s) => s.resetRequirements);

  // Track last project id we hydrated from, so we don't re-hydrate on
  // every render and don't accidentally wipe edits.
  const lastHydratedForRef = useRef<string | null>(null);

  // Hydrate whenever the active project id changes.
  useEffect(() => {
    if (!currentProjectId) {
      if (lastHydratedForRef.current !== null) {
        resetRequirements();
        lastHydratedForRef.current = null;
      }
      return;
    }
    if (lastHydratedForRef.current === currentProjectId) return;
    const stored = readFromLocalStorage(currentProjectId);
    if (stored) {
      hydrateRequirements(stored);
    } else {
      resetRequirements();
    }
    lastHydratedForRef.current = currentProjectId;
  }, [currentProjectId, hydrateRequirements, resetRequirements]);

  // Persist on every requirements change (debounced via microtask).
  useEffect(() => {
    let pending = false;
    const unsubscribe = usePlannerStore.subscribe((state, prev) => {
      // Only run when one of the requirements fields changed.
      const changed =
        state.presetName !== prev.presetName ||
        state.mustInclude !== prev.mustInclude ||
        state.optionalInclude !== prev.optionalInclude ||
        state.walkwayMinCm !== prev.walkwayMinCm ||
        state.doorClearance !== prev.doorClearance ||
        state.windowAccess !== prev.windowAccess ||
        state.bedAgainstWall !== prev.bedAgainstWall ||
        state.flowVsStorage !== prev.flowVsStorage ||
        state.opennessVsCozy !== prev.opennessVsCozy;
      if (!changed) return;

      const pid = useStore.getState().currentProjectId;
      if (!pid) return;
      if (pending) return;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        const s = usePlannerStore.getState();
        const payload: RequirementsState = {
          presetName: s.presetName,
          mustInclude: s.mustInclude,
          optionalInclude: s.optionalInclude,
          walkwayMinCm: s.walkwayMinCm,
          doorClearance: s.doorClearance,
          windowAccess: s.windowAccess,
          bedAgainstWall: s.bedAgainstWall,
          flowVsStorage: s.flowVsStorage,
          opennessVsCozy: s.opennessVsCozy,
        };
        writeToLocalStorage(pid, payload);
      });
    });
    return unsubscribe;
  }, []);
}
