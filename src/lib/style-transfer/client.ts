"use client";

/**
 * Style transfer — extract a StyleBible from one (generated) project and
 * apply it to another scene as color tints on furniture materials.
 *
 * Flow:
 *   1. extractStyleBible(sourceProjectId)
 *      - Loads the project from IDB
 *      - If the project has an originalScene with style metadata, use that
 *        directly (no backend roundtrip needed — style was baked in at
 *        generation time)
 *      - Otherwise calls /api/director/style-anchor with the prompt to
 *        infer a style from textual description
 *
 *   2. previewStyleTransfer(targetFurniture, bible)
 *      - POSTs to /api/director/color-correct with scene + target palette
 *      - Returns per-piece tint suggestions
 *
 *   3. applyStyleTransfer(tints)
 *      - Snapshots current scene to the undo history
 *      - Applies material-override tints to each piece
 *      - Caller handles revert via normal undo stack (Ctrl+Z)
 *
 * Design: the backend is authoritative for color math (Delta-E clustering,
 * palette harmonization). This module is a typed client + undo-aware
 * applier. It does NOT reimplement color logic.
 */

import type { StyleBible } from "@/lib/director/rd-native-schema";
import { loadProject } from "@/lib/projects/projectStore";
import { useStore } from "@/lib/store";
import { applyMaterialOverride } from "@/lib/three/materialOverride";

export type PieceTint = {
  piece_id: string;
  tint_rgb: [number, number, number]; // 0-255
  original_rgb?: [number, number, number];
  confidence?: number;
};

export type ColorCorrectResponse = {
  tints: PieceTint[];
  warnings?: string[];
};

export type StyleTransferError = {
  kind: "unavailable" | "bad_source" | "bad_response" | "network";
  message: string;
};

/** Extract a StyleBible from a saved project. */
export async function extractStyleBible(
  sourceProjectId: string
): Promise<StyleBible | StyleTransferError> {
  const project = await loadProject(sourceProjectId);
  if (!project) {
    return { kind: "bad_source", message: "Source project not found" };
  }
  if (project.sceneSource !== "room-director") {
    return {
      kind: "bad_source",
      message: "Can only extract style from generated rooms",
    };
  }

  // Path 1: originalScene has style metadata already baked in
  const meta = (project.originalScene as unknown as { styleBible?: StyleBible })
    ?.styleBible;
  if (meta && meta.palette) {
    return meta;
  }

  // Path 2: infer style from project name or prompt via /style-anchor
  const prompt =
    project.name || (project as unknown as { prompt?: string }).prompt || "";
  if (!prompt) {
    return {
      kind: "bad_source",
      message: "No style info found on this project",
    };
  }

  try {
    const res = await fetch("/api/director/style-anchor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    if (!res.ok) {
      if (res.status === 503) {
        return {
          kind: "unavailable",
          message: "Style extraction service is offline",
        };
      }
      return { kind: "bad_response", message: `HTTP ${res.status}` };
    }
    const json = await res.json();
    if (!json || !json.palette) {
      return { kind: "bad_response", message: "Malformed style response" };
    }
    return json as StyleBible;
  } catch (e) {
    return {
      kind: "network",
      message: e instanceof Error ? e.message : "Network error",
    };
  }
}

/** Preview style transfer — get tints without applying them. */
export async function previewStyleTransfer(
  bible: StyleBible
): Promise<ColorCorrectResponse | StyleTransferError> {
  const s = useStore.getState();
  const scene = {
    pieces: s.furniture.map((f) => ({
      id: f.id,
      category: f.label,
      color_rgb: hexToRgb(f.color),
    })),
  };

  try {
    const res = await fetch("/api/director/color-correct", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scene,
        target_palette: bible.palette,
        strength: 0.6,
      }),
    });
    if (!res.ok) {
      if (res.status === 503) {
        return {
          kind: "unavailable",
          message: "Color correction service is offline",
        };
      }
      return { kind: "bad_response", message: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as ColorCorrectResponse;
    if (!Array.isArray(json.tints)) {
      return { kind: "bad_response", message: "Malformed tint response" };
    }
    return json;
  } catch (e) {
    return {
      kind: "network",
      message: e instanceof Error ? e.message : "Network error",
    };
  }
}

/** Apply tints to current scene. Snapshots undo history first. */
export function applyStyleTransfer(tints: PieceTint[]): number {
  const s = useStore.getState();
  s.pushSnapshot(); // so ⌘Z reverts the whole transfer in one step

  let applied = 0;
  for (const t of tints) {
    const piece = s.furniture.find((f) => f.id === t.piece_id);
    if (!piece) continue;
    const hex = rgbToHex(t.tint_rgb);
    s.updateFurniture(t.piece_id, { color: hex });
    applied++;
  }
  return applied;
}

/** High-level convenience: extract → preview → apply in one call.
 *  Returns the count of pieces tinted, or an error. */
export async function transferStyle(
  sourceProjectId: string
): Promise<{ applied: number; styleName: string } | StyleTransferError> {
  const bibleOrErr = await extractStyleBible(sourceProjectId);
  if ("kind" in bibleOrErr) return bibleOrErr;

  const previewOrErr = await previewStyleTransfer(bibleOrErr);
  if ("kind" in previewOrErr) return previewOrErr;

  const count = applyStyleTransfer(previewOrErr.tints);
  return { applied: count, styleName: bibleOrErr.name };
}

// ─── Color utilities ──────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [128, 128, 128];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(rgb: [number, number, number]): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const hex = rgb.map((c) => clamp(c).toString(16).padStart(2, "0")).join("");
  return `#${hex}`;
}
