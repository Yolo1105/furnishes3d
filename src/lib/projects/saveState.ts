"use client";

/**
 * Save state singleton — a lightweight observable that tracks the app's
 * current save status ("idle", "dirty", "saving", "saved").
 *
 * Not a Zustand store (overkill). Just a minimal publish/subscribe
 * that autoSave writes to and the SaveStateIndicator reads from.
 *
 * States:
 *   - idle: no project loaded, nothing to save
 *   - dirty: changes pending, autosave will fire after debounce
 *   - saving: write in flight
 *   - saved: no changes pending, last save succeeded
 *   - error: last save failed (unusual)
 */

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";

type Listener = (state: SaveState, meta: { savedAt?: number }) => void;

let current: SaveState = "idle";
let lastSavedAt: number | undefined = undefined;
const listeners = new Set<Listener>();

export function getSaveState(): { state: SaveState; savedAt?: number } {
  return { state: current, savedAt: lastSavedAt };
}

export function setSaveState(state: SaveState): void {
  current = state;
  if (state === "saved") {
    lastSavedAt = Date.now();
  }
  for (const l of listeners) {
    try {
      l(current, { savedAt: lastSavedAt });
    } catch {
      // bad listener shouldn't break others
    }
  }
}

export function subscribeSaveState(listener: Listener): () => void {
  listeners.add(listener);
  // Prime the listener with current state
  try {
    listener(current, { savedAt: lastSavedAt });
  } catch {
    // bad listener shouldn't throw on subscribe
  }
  return () => {
    listeners.delete(listener);
  };
}
