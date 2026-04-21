// Shared types across slices and components.
import type { Object3D } from "three";

// ─── Room ────────────────────────────────────────────────────────────────

export interface RoomMeta {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  width: number;
  depth: number;
  height: number;
}

// ─── Furniture ───────────────────────────────────────────────────────────

export type FurnitureShape =
  | "rect"
  | "circle"
  | "thin-rect"
  | "l-shape"
  // Old-project shape names (from catalog/templates)
  | "box"
  | "sofa"
  | "bed"
  | "table"
  | "chair"
  | "lamp"
  | "sink"
  | "toilet"
  | "shelf"
  | string;

export interface FurnitureItem {
  id: string;
  label: string;
  shape: FurnitureShape;
  color: string;
  /** World-space center X (meters). Derived from matrixWorld at load. */
  x: number;
  /** World-space floor Y (meters). */
  y: number;
  /** World-space center Z (meters). Derived from matrixWorld at load. */
  z: number;
  /** Bounding box width along X (meters). */
  width: number;
  /** Bounding box depth along Z (meters). */
  depth: number;
  /** Bounding box height along Y (meters). */
  height: number;
  /** Y-axis rotation. Only 90° increments. */
  rotation: 0 | 90 | 180 | 270;
  /** User visibility toggle (eye icon). */
  visible: boolean;
  /** Soft-delete flag for GLB-origin items. Hidden from Placed list,
   *  shown in Removed section for restore. */
  isHidden?: boolean;
  /** Original GLB node names for this item. Used by catalog spawn,
   *  persistence re-linking, and debugging. */
  nodeNames: string[];
  /** If this item was spawned from the catalog (not original GLB). */
  catalogAssetId?: string;
  /** Room assignment (for future multi-room). */
  roomId?: string;
  /** Arbitrary metadata. */
  meta?: Record<string, unknown>;
  /** Runtime wrapper group that owns reparented meshes. Not persisted.
   *  Optional because items loaded from persistence don't have wrappers
   *  until merged with the live scene. */
  wrapperGroup?: Object3D;
}

// ─── Walls ───────────────────────────────────────────────────────────────

export interface WallSegment {
  /** Optional ID for hand-authored walls. Cross-section walls use auto-IDs. */
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  /** Wall thickness in meters. Defaults to 0.15 for cross-section walls. */
  thickness: number;
}

// ─── Openings ────────────────────────────────────────────────────────────

export type OpeningKind = "door" | "window" | "arch";

export interface Opening {
  id: string;
  kind: OpeningKind;
  wallId?: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  swing?: "left" | "right";
  meta?: Record<string, unknown>;
}

// ─── Waypoints ───────────────────────────────────────────────────────────

export interface Waypoint {
  id: string;
  x: number;
  z: number;
  label?: string;
  lookAtX?: number;
  lookAtZ?: number;
  pauseSeconds?: number;
  reachable?: boolean;
  segmentWarning?: string;
}

// ─── Rooms ───────────────────────────────────────────────────────────────

export interface Room {
  id: string;
  name: string;
  apartmentId: string;
  layoutX?: number;
  layoutY?: number;
  width?: number;
  depth?: number;
  height?: number;
  roomType?: string;
}

// ─── Apartments ──────────────────────────────────────────────────────────

export interface ApartmentTemplate {
  id: string;
  name: string;
  modelPath: string;
  rooms: Room[];
}

export interface ApartmentSummary {
  id: string;
  name: string;
  glbUrl: string;
  thumbnailUrl?: string;
}

// ─── Camera + interaction ────────────────────────────────────────────────

export type CameraMode = "orbit" | "walk" | "tour" | "floorplan";
export type InteractionState = "idle" | "selected" | "dragging" | "rotating";

// ─── AI ──────────────────────────────────────────────────────────────────

export interface AiPendingPlan {
  reply: string;
  actions: AiAction[];
}

export interface AiAction {
  type: "move" | "rotate" | "add" | "delete" | "duplicate" | "setVisibility";
  targetId?: string;
  payload?: Record<string, unknown>;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: number;
}

// ─── Environment presets ─────────────────────────────────────────────────

export interface EnvPreset {
  label: string;
  value: string;
}

export const ENV_PRESETS: EnvPreset[] = [
  { label: "Default", value: "apartment" },
  { label: "Dawn", value: "dawn" },
  { label: "Morning", value: "park" },
  { label: "Afternoon", value: "lobby" },
  { label: "Sunset", value: "sunset" },
  { label: "Night", value: "night" },
];
