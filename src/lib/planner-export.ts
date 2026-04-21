"use client";

// Export / Share helpers.
//
// Export: builds a Project-shaped JSON payload from current store state
// (mirroring what useAutoSave persists to IndexedDB) and triggers a
// browser download. Pure client-side; no server.
//
// Share: builds a URL pointing at /planner with the current project id
// in the query string, copies it to the clipboard. The viewer side
// doesn't have to know anything about this — the ProjectPicker will
// load the matching project on page load if the id matches.

import { useStore } from "@/lib/store";
import {
  stripRuntimeFields,
  PROJECT_SCHEMA_VERSION,
} from "@/lib/projects/projectStore";

function safeFilename(name: string): string {
  return name
    .trim()
    .replace(/[^a-zA-Z0-9\-_ ]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 60) || "project";
}

export interface ExportResult {
  ok: boolean;
  filename?: string;
  error?: string;
}

export function exportCurrentProject(): ExportResult {
  const s = useStore.getState();
  if (!s.currentProjectId) {
    return { ok: false, error: "No active project to export" };
  }
  const payload = {
    id: s.currentProjectId,
    name: s.currentProjectName || "Untitled",
    apartmentId: "apartamento",
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: s.currentProjectCreatedAt || Date.now(),
    updatedAt: Date.now(),
    itemCount: s.furniture.length,
    furniture: stripRuntimeFields(s.furniture),
    openings: s.openings,
    customWaypoints: s.customWaypoints,
  };

  try {
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const filename = `${safeFilename(payload.name)}.json`;
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoke on next tick so the download has time to start.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, filename };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export interface ShareResult {
  ok: boolean;
  url?: string;
  copied?: boolean;
  error?: string;
}

export async function shareCurrentProject(): Promise<ShareResult> {
  const s = useStore.getState();
  if (!s.currentProjectId) {
    return { ok: false, error: "No active project to share" };
  }
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  const url = `${origin}/planner?project=${encodeURIComponent(
    s.currentProjectId,
  )}`;

  // Try the Clipboard API first. Fall back to the legacy execCommand
  // path for older browsers and insecure contexts.
  let copied = false;
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      await navigator.clipboard.writeText(url);
      copied = true;
    } else if (typeof document !== "undefined") {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      }
      document.body.removeChild(ta);
    }
  } catch {
    copied = false;
  }

  return { ok: true, url, copied };
}
