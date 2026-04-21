/**
 * Studio-wide types — shared across Generate, Arrange, and Room tabs.
 *
 * These mirror the shape of furnishes_prod's equivalents so the eventual
 * integration is a find-and-replace:
 *   StudioTab            → StudioTab          (same)
 *   CatalogPiece         → FurnitureStudioPiece (Prisma)
 *   MeshModelId          → MeshModelId        (same)
 *   QualityTier          → GenerationQuality  (same)
 *   GenerateProgressEvent → Progress           (same stages)
 */

// ======================================================================
// Tabs
// ======================================================================

/**
 * Four Studio modes:
 *   - generate: single piece from one prompt
 *   - arrange:  take existing catalog pieces, place in a room
 *   - budget:   pick a furniture basket under a budget (shopping list)
 *   - room:     whole room from one prompt (Room Director)
 */
export type StudioTab = "generate" | "arrange" | "budget" | "room";

/**
 * Human-readable tab labels. "generate" displays as "Pieces" to distinguish
 * single-piece generation (this tab) from whole-room generation (Room tab,
 * also at top-level /generate). UX Turn 2 rename.
 */
export const STUDIO_TAB_LABELS: Record<StudioTab, string> = {
  generate: "Pieces",
  arrange: "Arrange",
  budget: "Budget",
  room: "Room",
};

export const STUDIO_TAB_ORDER: StudioTab[] = ["generate", "arrange", "budget", "room"];

// ======================================================================
// Budget tab — shared with the backend's /design/budget/* endpoints
// ======================================================================

/** Names the Python /design/budget/* endpoints recognize. */
export const BUDGET_STYLES = [
  "Scandinavian",
  "Midcentury",
  "Contemporary",
  "Industrial",
  "Modern",
  "Farmhouse",
  "Traditional",
  "Transitional",
  "Rustic",
  "Craftsman",
  "Eclectic",
  "Victorian",
  "Asian",
  "Beach",
  "Mediterranean",
  "Southwestern",
  "Tropical",
] as const;
export type BudgetStyle = (typeof BUDGET_STYLES)[number];

/** Catalog categories in the budget backend (6 total). */
export type BudgetCatalogCategory =
  | "beds"
  | "chairs"
  | "sofas"
  | "tables"
  | "lamps"
  | "dressers";

export const BUDGET_CATEGORY_ORDER: BudgetCatalogCategory[] = [
  "beds",
  "chairs",
  "sofas",
  "tables",
  "lamps",
  "dressers",
];

/**
 * Mapping from our 12-category Studio taxonomy onto the 6-category catalog.
 * Lets the user check "armchair" as a required piece and the catalog resolves
 * it to "chairs". Keep in sync with CATEGORY_MAP in budget_bridge.py.
 */
export const STUDIO_TO_BUDGET_CATEGORY: Record<string, BudgetCatalogCategory> = {
  bed: "beds",
  chair: "chairs",
  armchair: "chairs",
  sofa: "sofas",
  table: "tables",
  desk: "tables",
  nightstand: "tables",
  floor_lamp: "lamps",
  wardrobe: "dressers",
  bookshelf: "dressers",
};

export type BudgetBasketItem = {
  category: BudgetCatalogCategory;
  style: string;
  price: number;
};

export type BudgetBasketStatus = "optimal" | "greedy" | "partial" | "infeasible";

export type BudgetBasket = {
  basket: BudgetBasketItem[];
  total: number;
  budget: number;
  remaining: number;
  status: BudgetBasketStatus;
  missing_categories: string[];
  notes: string[];
};

export type BudgetHistogram = {
  bin_edges: number[];
  counts: number[];
};

export type BudgetCategoryStats = {
  count: number;
  min: number;
  max: number;
  mean: number;
  p50: number;
  histogram?: BudgetHistogram;
};

export type BudgetCatalog = {
  items: BudgetBasketItem[];
  stats_by_category: Record<string, BudgetCategoryStats>;
  available_styles: string[];
  available_categories: string[];
};

// ======================================================================
// Generation quality + models
// ======================================================================

export type QualityTier = "fast" | "balanced" | "high";

export const QUALITY_LABELS: Record<QualityTier, string> = {
  fast: "Fast",
  balanced: "Balanced",
  high: "High",
};

export const QUALITY_HINTS: Record<QualityTier, string> = {
  fast: "Fast — rough preview. Lower-poly mesh, quick to iterate.",
  balanced:
    "Balanced — recommended. Studio-grade mesh and textures at a sensible cost.",
  high: "High — detailed mesh, heavier textures. Longer wait, worth it for hero shots.",
};

export const QUALITY_ORDER: QualityTier[] = ["fast", "balanced", "high"];

/**
 * Mesh backend ids — aligned with fal.ai providers + our UI model picker.
 */
export type MeshModelId = "hunyuan3d" | "meshy" | "triposr" | "stable3d";

export const MESH_MODEL_META: Record<
  MeshModelId,
  { name: string; tag: string; approxSeconds: number; meta: string }
> = {
  hunyuan3d: {
    name: "Hunyuan3D",
    tag: "HNY",
    approxSeconds: 45,
    meta: "Best textures · ~45s",
  },
  meshy: {
    name: "Meshy",
    tag: "MSH",
    approxSeconds: 60,
    meta: "Cleanest topology · ~60s",
  },
  triposr: {
    name: "TripoSR",
    tag: "TRP",
    approxSeconds: 10,
    meta: "Fastest, open source · ~10s",
  },
  stable3d: {
    name: "Stable3D",
    tag: "S3D",
    approxSeconds: 30,
    meta: "Trellis on Fal · ~30–90s",
  },
};

export const MESH_MODEL_ORDER: MeshModelId[] = [
  "hunyuan3d",
  "meshy",
  "triposr",
  "stable3d",
];

/** Map our UI mesh-model id to the internal fal provider class name. */
export function meshModelToProviderName(
  m: MeshModelId
): "hunyuan3d" | "trellis" | "triposr" | "meshy" {
  return m === "stable3d" ? "trellis" : m;
}

// ======================================================================
// Catalog piece — mirrors FurnitureStudioPiece in your Prisma
// ======================================================================

export type CatalogPieceStatus = "generating" | "completed" | "failed";

/**
 * A single generated furniture piece, persisted to data/pieces/*.json.
 *
 * Field names intentionally match Prisma `FurnitureStudioPiece` so the
 * migration is one-to-one at integration time.
 */
export type CatalogPiece = {
  id: string;
  title: string;
  prompt: string;
  quality: {
    tier: QualityTier;
    imageQuality: QualityTier;
    meshQuality: QualityTier;
    meshModel: MeshModelId;
  };
  status: CatalogPieceStatus;
  providerImageUrl: string | null;
  providerGlbUrl: string | null;
  /** Lineage: for "new variation" flows. Null for root pieces. */
  sourcePieceId: string | null;
  /** Where this piece came from (which tab spawned it). */
  source: "generate" | "room_director";
  /** Optional back-reference to a saved room (for grouping) */
  roomContext: string | null;
  createdAt: string;
};

// ======================================================================
// Generate pipeline — SSE event shape mirroring your furnishes_prod
// ======================================================================

/**
 * Progress events emitted by /api/generate-piece.
 *
 * Intentionally identical to furnishes_prod's `types/generation.ts`
 * Progress union so the UI layer is portable when we integrate.
 *
 * Order: expanding → image_ready → meshing → done | artifact_ready | error
 */
export type GenerateProgress =
  | { stage: "expanding"; message: string }
  | { stage: "image_ready"; imageUrl: string }
  | { stage: "meshing"; message: string }
  | { stage: "done"; imageUrl: string; glbUrl: string }
  | {
      stage: "artifact_ready";
      pieceId: string;
      title: string;
      imageUrl: string;
      glbUrl: string;
      providerImageUrl: string;
      providerGlbUrl: string;
      sourcePieceId: string | null;
    }
  | { stage: "error"; message: string };

export type GenerateOptions = {
  meshQuality?: QualityTier;
  imageQuality?: QualityTier;
  meshModel?: MeshModelId;
};

// ======================================================================
// Filmstrip row — one per session generate run
// ======================================================================

export type FilmRow = {
  key: string;
  badge: number;
  model: MeshModelId;
  status: "generating" | "done" | "error";
  imageUrl?: string;
  glbUrl?: string;
  pieceId?: string;
  sourcePieceId?: string | null;
  error?: string;
};

// ======================================================================
// Arrange tab — shape presets + environment
// ======================================================================

export type RoomShapeId = "square" | "wide" | "tall" | "l";

export type RoomShapePreset = {
  id: RoomShapeId;
  widthM: number;
  depthM: number;
  label: string;
  dim: string;
};

export const ROOM_SHAPE_PRESETS: RoomShapePreset[] = [
  { id: "square", widthM: 4.0, depthM: 4.0, label: "Square", dim: "4 × 4 m" },
  { id: "wide", widthM: 5.0, depthM: 3.0, label: "Wide", dim: "5 × 3 m" },
  { id: "tall", widthM: 3.0, depthM: 5.0, label: "Tall", dim: "3 × 5 m" },
  { id: "l", widthM: 4.5, depthM: 4.5, label: "L-shape", dim: "Custom" },
];

export type EnvPreset = "morning" | "studio" | "golden" | "night" | "clean";

export const ENV_PRESET_ORDER: EnvPreset[] = [
  "morning",
  "studio",
  "golden",
  "night",
  "clean",
];

export const ENV_HINTS: Record<EnvPreset, string> = {
  morning: "Morning — warm soft light from the east.",
  studio: "Studio — neutral even fill, closest to a reference render.",
  golden: "Golden hour — long warm shadows, low sun angle.",
  night: "Night — warm lamp pools, deep shadows, cool ambient.",
  clean: "Clean — flat white, no shadows. Good for comparing shapes.",
};

/** Map our env preset to a drei `<Environment>` preset name. */
export function envToDreiPreset(
  env: EnvPreset
): "sunset" | "studio" | "night" | "warehouse" {
  switch (env) {
    case "morning":
      return "sunset";
    case "studio":
      return "studio";
    case "golden":
      return "sunset";
    case "night":
      return "night";
    case "clean":
      return "warehouse";
  }
}

// ======================================================================
// Placement (for Arrange tab)
// ======================================================================

export type ArrangedPlacement = {
  /** Catalog piece id */
  pieceId: string;
  orderIndex: number;
  /** Meters, room center is (0,0) */
  x: number;
  z: number;
  /** Y rotation in radians */
  rotationY: number;
};

// ======================================================================
// Validation helpers (ported from your room-arrange-planner.ts)
// ======================================================================

const MIN_ROOM_M = 0.5;
const MAX_ROOM_M = 80;
/** Minimum spacing between piece centers (matches scene layout budget). */
export const MIN_CENTER_SPACING_M = 0.52;

export function clampRoomMeters(n: number): number {
  if (!Number.isFinite(n)) return MIN_ROOM_M;
  return Math.min(Math.max(n, MIN_ROOM_M), MAX_ROOM_M);
}

export function parseRoomDimensionInput(
  raw: string
): { ok: true; meters: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, error: "Enter a width in meters." };
  const m = trimmed.replace(/,/g, ".").match(/[\d.]+/);
  if (!m) return { ok: false, error: "Use a number (meters)." };
  const n = parseFloat(m[0]);
  if (!Number.isFinite(n) || n <= 0)
    return { ok: false, error: "Use a positive number." };
  if (n < MIN_ROOM_M)
    return { ok: false, error: `At least ${MIN_ROOM_M} m.` };
  if (n > MAX_ROOM_M)
    return { ok: false, error: `At most ${MAX_ROOM_M} m for preview.` };
  return { ok: true, meters: n };
}

export function canAddAnotherPiece(
  widthM: number,
  currentCount: number
): boolean {
  const next = currentCount + 1;
  const required = next * MIN_CENTER_SPACING_M + 0.2;
  return widthM >= required;
}
