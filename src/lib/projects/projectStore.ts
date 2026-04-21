import { get, set, del } from "idb-keyval";
import { log } from "@/lib/debug";
import type {
  FurnitureItem,
  Opening,
  Waypoint,
  WallSegment,
  RoomMeta,
} from "@/lib/store/types";

export const PROJECT_SCHEMA_VERSION = "3.1.0";

/** Scene source — where this project's scene originated from.
 *  "viewer": built in interior-studio with a loaded apartment GLB
 *  "room-director": generated at /generate via the Python pipeline
 */
export type SceneSource = "viewer" | "room-director";

export interface ProjectSummary {
  id: string;
  name: string;
  apartmentId: string;
  updatedAt: number;
  itemCount: number;
  sceneSource?: SceneSource;
}

export interface Project extends ProjectSummary {
  schemaVersion: string;
  createdAt: number;
  furniture: StoredFurniture[];
  openings: Opening[];
  customWaypoints: Waypoint[];

  // Turn 6 additions — needed for Room-Director-generated scenes which
  // don't load a shared apartment GLB; the room geometry has to be
  // persisted per-project.
  sceneSource?: SceneSource;
  roomMeta?: RoomMeta | null;
  userWalls?: WallSegment[];

  // Frozen snapshot of the scene as originally generated.
  // Only populated when sceneSource === "room-director".
  // Enables "Reset to original" without losing the generation provenance.
  originalScene?: {
    furniture: StoredFurniture[];
    openings: Opening[];
    roomMeta: RoomMeta;
    userWalls: WallSegment[];
    createdAt: number;
  } | null;
}

export interface StoredFurniture {
  id: string;
  label: string;
  shape: string;
  color: string;
  x: number; y: number; z: number;
  width: number; depth: number; height: number;
  rotation: 0 | 90 | 180 | 270;
  visible: boolean;
  isHidden?: boolean;
  nodeNames: string[];
  catalogAssetId?: string;
  roomId?: string;
  meta?: Record<string, unknown>;
}

const LIST_KEY = "project-list";
const P_KEY = (id: string) => `project:${id}`;
const T_KEY = (id: string) => `project-thumb:${id}`;

export function stripRuntimeFields(items: readonly FurnitureItem[]): StoredFurniture[] {
  return items.map((f) => ({
    id: f.id, label: f.label, shape: f.shape as string, color: f.color,
    x: f.x, y: f.y, z: f.z,
    width: f.width, depth: f.depth, height: f.height,
    rotation: f.rotation, visible: f.visible, isHidden: f.isHidden,
    nodeNames: f.nodeNames ?? [], catalogAssetId: f.catalogAssetId,
    roomId: f.roomId, meta: f.meta,
  }));
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const list = (await get<ProjectSummary[]>(LIST_KEY)) ?? [];
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadProject(id: string): Promise<Project | null> {
  const p = await get<Project>(P_KEY(id));
  if (!p) return null;
  return migrateProject(p);
}

export async function loadThumbnail(id: string): Promise<string | null> {
  return (await get<string>(T_KEY(id))) ?? null;
}

export async function saveProject(p: Project, thumbnail?: string): Promise<void> {
  p.updatedAt = Date.now();

  // Preserve originalScene from existing stored project if the incoming
  // payload doesn't carry one (autosave path doesn't — only the initial
  // "save as new project" path sets it).
  if (p.originalScene === undefined) {
    const existing = await get<Project>(P_KEY(p.id));
    if (existing?.originalScene) {
      p.originalScene = existing.originalScene;
    }
  }

  await set(P_KEY(p.id), p);
  if (thumbnail) await set(T_KEY(p.id), thumbnail);
  const list = (await get<ProjectSummary[]>(LIST_KEY)) ?? [];
  const summary: ProjectSummary = {
    id: p.id,
    name: p.name,
    apartmentId: p.apartmentId,
    updatedAt: p.updatedAt,
    itemCount: p.furniture.length,
    sceneSource: p.sceneSource,
  };
  const i = list.findIndex((s) => s.id === p.id);
  if (i >= 0) list[i] = summary; else list.push(summary);
  await set(LIST_KEY, list);
}

export async function deleteProject(id: string): Promise<void> {
  await del(P_KEY(id));
  await del(T_KEY(id));
  const list = (await get<ProjectSummary[]>(LIST_KEY)) ?? [];
  await set(LIST_KEY, list.filter((s) => s.id !== id));
}

export function createProject(
  name: string,
  apartmentId: string,
  sceneSource: SceneSource = "viewer"
): Project {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 8)}`,
    name,
    apartmentId,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    itemCount: 0,
    furniture: [],
    openings: [],
    customWaypoints: [],
    sceneSource,
    roomMeta: null,
    userWalls: [],
    originalScene: null,
  };
}

export function migrateProject(p: Project): Project {
  const major = parseInt((p.schemaVersion || "0").split(".")[0], 10);
  if (major < 3) {
    log.warn(`[Projects] Migrating "${p.name}" from schema ${p.schemaVersion} → ${PROJECT_SCHEMA_VERSION}`);
    // Discard non-catalog positions — they re-derive from runtime extraction
    p.furniture = p.furniture.filter((f) => !!f.catalogAssetId);
    p.schemaVersion = PROJECT_SCHEMA_VERSION;
  }

  // 3.0.0 → 3.1.0: fill new fields with sensible defaults for pre-existing
  // projects so the new viewer code doesn't crash on them.
  if (p.schemaVersion === "3.0.0") {
    p.sceneSource = "viewer";
    p.roomMeta = null;
    p.userWalls = [];
    p.originalScene = null;
    p.schemaVersion = PROJECT_SCHEMA_VERSION;
  }

  // Safety: if a 3.1.0 project somehow arrives without the new fields
  // (malformed or partial save), fill them with defaults.
  if (p.sceneSource === undefined) p.sceneSource = "viewer";
  if (p.userWalls === undefined) p.userWalls = [];
  if (p.originalScene === undefined) p.originalScene = null;

  return p;
}
