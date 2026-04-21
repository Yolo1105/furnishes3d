"use client";

/**
 * SaveStateIndicator — ambient save status in the top nav.
 *
 * Four visible states:
 *   - (hidden) when no project loaded
 *   - "• Unsaved" when dirty (amber dot)
 *   - "⟳ Saving…" while writing
 *   - "✓ Saved just now" / "✓ Saved Xm ago" when complete
 *
 * Eliminates the common user anxiety of "did my work save?". Updates
 * live without re-renders higher up the tree.
 */

import React, { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import {
  subscribeSaveState,
  type SaveState,
} from "@/lib/projects/saveState";

export function SaveStateIndicator() {
  const [state, setState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<number | undefined>(undefined);
  const currentProjectId = useStore((s) => s.currentProjectId);

  useEffect(() => {
    return subscribeSaveState((s, meta) => {
      setState(s);
      setSavedAt(meta.savedAt);
    });
  }, []);

  // Ticker to keep "Xm ago" fresh
  const [, setTick] = useState(0);
  useEffect(() => {
    if (state !== "saved") return;
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, [state]);

  // Don't show anything if there's no project yet
  if (!currentProjectId) return null;

  const display = renderState(state, savedAt);
  if (!display) return null;

  return (
    <div
      className="flex items-center gap-1.5 pr-3"
      style={{ fontSize: 10, color: display.color }}
      aria-live="polite"
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: display.dot,
          display: "inline-block",
        }}
      />
      <span>{display.text}</span>
    </div>
  );
}

function renderState(state: SaveState, savedAt?: number) {
  switch (state) {
    case "dirty":
      return { text: "Unsaved changes", color: "#8A7461", dot: "#C4915A" };
    case "saving":
      return { text: "Saving…", color: "#8A7461", dot: "#C4915A" };
    case "saved": {
      const ago = savedAt ? timeAgo(savedAt) : "just now";
      return { text: `Saved ${ago}`, color: "#8A7461", dot: "#7CAE7A" };
    }
    case "error":
      return { text: "Save failed", color: "#A54D3D", dot: "#A54D3D" };
    case "idle":
    default:
      return null;
  }
}

function timeAgo(ts: number): string {
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 10) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return new Date(ts).toLocaleDateString();
}
