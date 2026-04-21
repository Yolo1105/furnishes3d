// Requirements slice — user preferences that shape arrangement generation
// and score weighting. Lives inside the isolated planner-store so it
// never touches the main interior-studio store.
//
// The actual store wiring happens in planner-store.ts; this file
// defines the slice creator so planner-store stays readable.

export type BedAgainstWall = "prefer" | "required" | "off";

/** Canonical list of categories the Requirements tab exposes as
 *  "must-include" switches. Single source of truth — consumed by the
 *  slice defaults, presets, and the RequirementsTab UI. */
export const MUST_INCLUDE_CATEGORIES = ["bed", "desk", "wardrobe"] as const;

/** Canonical list of "optional include" categories. Same single-source
 *  rule. */
export const OPTIONAL_INCLUDE_CATEGORIES = [
  "rug",
  "nightstand",
  "lamp",
] as const;

export type MustIncludeCategory = (typeof MUST_INCLUDE_CATEGORIES)[number];
export type OptionalIncludeCategory =
  (typeof OPTIONAL_INCLUDE_CATEGORIES)[number];

/** Build an initial Record<string, boolean> from a list of keys + a
 *  default value. Avoids repeating the three-item object literal in
 *  defaults + every preset. */
export function categoryMap<K extends string>(
  keys: readonly K[],
  value: boolean,
): Record<K, boolean> {
  return keys.reduce(
    (acc, k) => {
      acc[k] = value;
      return acc;
    },
    {} as Record<K, boolean>,
  );
}

export interface RequirementsState {
  // Active preset name (null = custom / user has tweaked values)
  presetName: string | null;

  // Must-include items (keyed by category string, case-insensitive match
  // against catalog categories). Defaults cover the common starter set.
  mustInclude: Record<string, boolean>;
  optionalInclude: Record<string, boolean>;

  // Walkway minimum width in centimetres. UI shows inches but we store cm.
  // Defaults to 75cm ≈ 30".
  walkwayMinCm: number;

  // Constraint switches
  doorClearance: boolean;
  windowAccess: boolean;
  bedAgainstWall: BedAgainstWall;

  // Priority sliders (0..100).
  // 0 = all-Flow / all-Open, 100 = all-Storage / all-Cozy.
  flowVsStorage: number;
  opennessVsCozy: number;
}

export interface RequirementsActions {
  setPreset: (name: string | null) => void;
  setMustInclude: (key: string, value: boolean) => void;
  setOptionalInclude: (key: string, value: boolean) => void;
  setWalkwayMinCm: (v: number) => void;
  setDoorClearance: (v: boolean) => void;
  setWindowAccess: (v: boolean) => void;
  setBedAgainstWall: (v: BedAgainstWall) => void;
  setFlowVsStorage: (v: number) => void;
  setOpennessVsCozy: (v: number) => void;
  /** Replace the whole slice atomically — used by preset application
   *  and by persistence hydration. */
  hydrateRequirements: (partial: Partial<RequirementsState>) => void;
  resetRequirements: () => void;
}

export type RequirementsSlice = RequirementsState & RequirementsActions;

export const DEFAULT_REQUIREMENTS: RequirementsState = {
  presetName: null,
  mustInclude: categoryMap(MUST_INCLUDE_CATEGORIES, true),
  optionalInclude: categoryMap(OPTIONAL_INCLUDE_CATEGORIES, false),
  walkwayMinCm: 75,
  doorClearance: true,
  windowAccess: true,
  bedAgainstWall: "prefer",
  flowVsStorage: 50,
  opennessVsCozy: 50,
};

type Setter = (
  partial:
    | Partial<RequirementsSlice>
    | ((state: RequirementsSlice) => Partial<RequirementsSlice>),
) => void;

export function createRequirementsSlice(set: Setter): RequirementsSlice {
  return {
    ...DEFAULT_REQUIREMENTS,

    setPreset: (name) => set({ presetName: name }),
    setMustInclude: (key, value) =>
      set((s) => ({
        presetName: null, // edits drop preset selection
        mustInclude: { ...s.mustInclude, [key]: value },
      })),
    setOptionalInclude: (key, value) =>
      set((s) => ({
        presetName: null,
        optionalInclude: { ...s.optionalInclude, [key]: value },
      })),
    setWalkwayMinCm: (v) => set({ presetName: null, walkwayMinCm: v }),
    setDoorClearance: (v) => set({ presetName: null, doorClearance: v }),
    setWindowAccess: (v) => set({ presetName: null, windowAccess: v }),
    setBedAgainstWall: (v) => set({ presetName: null, bedAgainstWall: v }),
    setFlowVsStorage: (v) => set({ presetName: null, flowVsStorage: v }),
    setOpennessVsCozy: (v) => set({ presetName: null, opennessVsCozy: v }),

    hydrateRequirements: (partial) => set(partial),
    resetRequirements: () => set({ ...DEFAULT_REQUIREMENTS }),
  };
}
