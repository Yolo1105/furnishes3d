/**
 * Session storage — lightweight localStorage persistence for the Studio
 * workspace across page reloads.
 *
 * Mirrors furnishes_prod's studio-workspace-storage pattern but simpler:
 * we only persist what's needed to resume a session mid-work. Filmstrip
 * URLs are kept (they're fal.ai CDN URLs, long-lived enough for a reload).
 *
 * NOT for durable storage. All persisted content is ephemeral — the real
 * source of truth is data/pieces/*.json and data/rooms/*.json on disk.
 *
 * Schema version: v1. Bump if we break the shape.
 */

"use client";

import type {
  FilmRow,
  MeshModelId,
  QualityTier,
  StudioTab,
} from "@/lib/studio/studio-types";

const STORAGE_KEY = "room-director:workspace:v1";

export type WorkspaceSnapshot = {
  version: 1;
  tab: StudioTab;
  // Generate tab state
  generate: {
    prompt: string;
    quality: QualityTier;
    models: MeshModelId[];
    filmRows: FilmRow[];
    activeKey: string;
  };
  // Arrange tab state
  arrange: {
    roomShapeId: "square" | "wide" | "tall" | "l";
    widthStr: string;
    depthStr: string;
    environment: "morning" | "studio" | "golden" | "night" | "clean";
    placedPieceIds: string[];
    selectedPieceId: string | null;
  };
  // Budget tab state
  budget: {
    budget: number;
    style: string;
    requiredCats: string[];
    solver: "knapsack" | "hybrid";
    iterations: number;
  };
  // Room tab state (we keep prompt; the generated scene lives in saved
  // rooms, not session storage)
  room: {
    prompt: string;
  };
  savedAt: number;
};

export function loadSession(): WorkspaceSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceSnapshot;
    if (parsed.version !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(snapshot: Omit<WorkspaceSnapshot, "savedAt">): void {
  if (typeof window === "undefined") return;
  try {
    const withTs: WorkspaceSnapshot = { ...snapshot, savedAt: Date.now() };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(withTs));
  } catch {
    // Quota exceeded or storage disabled — ignore. Session state is nice-to-have.
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function defaultSnapshot(): Omit<WorkspaceSnapshot, "savedAt"> {
  return {
    version: 1,
    tab: "generate",
    generate: {
      prompt: "",
      quality: "balanced",
      models: ["hunyuan3d"],
      filmRows: [],
      activeKey: "",
    },
    arrange: {
      roomShapeId: "square",
      widthStr: "4.0 m",
      depthStr: "4.0 m",
      environment: "morning",
      placedPieceIds: [],
      selectedPieceId: null,
    },
    budget: {
      budget: 3000,
      style: "Scandinavian",
      requiredCats: ["bed", "chair", "table"],
      solver: "knapsack",
      iterations: 200,
    },
    room: {
      prompt: "",
    },
  };
}
