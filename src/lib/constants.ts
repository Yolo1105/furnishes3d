// ─── Camera & movement ─────────────────────────────────────────────────
export const EYE_HEIGHT = 1.60;
export const WALK_SPEED = 3.5;
export const SPRINT_SPEED = 6.0;
export const WALK_BOUNDS_MARGIN = 0.3;
export const BODY_RADIUS = 0.25;

// ─── Pathfinding + walkability grid ────────────────────────────────────
export const CELL_SIZE = 0.15;
export const PATH_BODY_RADIUS = 0.15;
export const WALKABILITY_THRESHOLD = 0.85;
export const DOOR_INSET = 0.3;

// ─── Tour playback ────────────────────────────────────────────────────
export const PLAN_ANIM_DURATION_MS = 18000;

// ─── Persistence ──────────────────────────────────────────────────────
export const MAX_UNDO_DEPTH = 50;
export const AUTOSAVE_DEBOUNCE_MS = 500;

// ─── Interaction ──────────────────────────────────────────────────────
export const GRID_STEP = 0.1;
export const WALL_SNAP_THRESHOLD = 0.25;
export const COLLISION_EPSILON = 0.001;
export const HOTSPOT_GRID_STEP = 1.8;
export const FLY_DURATION_MS = 1200;

// ─── Wall extraction ─────────────────────────────────────────────────
export const WALL_SLICE_Y = 1.2;
export const WALL_MIN_SEGMENT_LENGTH = 0.05;
export const WALL_HALF_THICKNESS = 0.08;

// ─── Design tokens ───────────────────────────────────────────────────
export const COLORS = {
  bg: "#F8EDE4",
  cream: "#FDF8F3",
  roomFill: "#FDF6EF",
  wallLight: "#E8DDD0",
  wallHatch: "#E8DDD0",
  split: "#B9AA98",
  grid: "#DCCFC2",
  gridDot: "#CDBFAF",
  text: "#5C4A3A",
  dim: "#8F7F6E",
  muted: "#ADA093",
  brandOrange: "#e7551a",
  problemRed: "#c82828",
  hoverBg: "#F5ECE2",
  selectedBg: "#FFF5ED",
  border: "#E8DDD0",
};

// ─── Camera modes ────────────────────────────────────────────────────
export const INITIAL_CAMERA_MODE = "orbit" as const;

// ─── Furniture layer prefixes ────────────────────────────────────────
export const FURNITURE_PREFIXES = ["4_", "5_", "6_", "7_"];
export const SKIP_PREFIXES = ["1_", "2_", "3_"];
export const EXCLUDE_ITEMS = [
  "4_Glass",
  "4_Ceramic",
];
