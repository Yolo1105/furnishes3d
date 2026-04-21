// Named requirements presets. Selecting a preset hydrates the whole
// requirements slice with the bundle below.
//
// Preset names match the room-planner-ui mock. Values are tuned
// conservatively so each preset produces a visibly different score
// profile via the scorer's priority weights.

import type { RequirementsState } from "@/lib/store/requirements-slice";
import {
  DEFAULT_REQUIREMENTS,
  MUST_INCLUDE_CATEGORIES,
  OPTIONAL_INCLUDE_CATEGORIES,
  categoryMap,
} from "@/lib/store/requirements-slice";

export interface Preset {
  id: string;
  name: string;
  description: string;
  values: Omit<RequirementsState, "presetName">;
}

// Build fresh default maps per preset so mutations can't leak across
// presets. `...DEFAULT_REQUIREMENTS` already clones at the top level,
// but the category maps are nested objects that need their own copy.
const baseMust = () => categoryMap(MUST_INCLUDE_CATEGORIES, true);
const baseOpt = () => categoryMap(OPTIONAL_INCLUDE_CATEGORIES, false);

export const PRESETS: Preset[] = [
  {
    id: "small-space-safe",
    name: "Small space safe",
    description: "Wide walkways, no door blockers, no wasted corners.",
    values: {
      ...DEFAULT_REQUIREMENTS,
      mustInclude: { ...baseMust(), wardrobe: false },
      optionalInclude: { ...baseOpt() },
      walkwayMinCm: 90,
      doorClearance: true,
      windowAccess: true,
      bedAgainstWall: "required",
      flowVsStorage: 25, // favour flow
      opennessVsCozy: 30, // favour openness
    },
  },
  {
    id: "open-flow",
    name: "Open flow",
    description: "Prioritise unobstructed paths and visual openness.",
    values: {
      ...DEFAULT_REQUIREMENTS,
      mustInclude: { ...baseMust() },
      optionalInclude: { ...baseOpt(), rug: true },
      walkwayMinCm: 90,
      doorClearance: true,
      windowAccess: true,
      bedAgainstWall: "prefer",
      flowVsStorage: 15,
      opennessVsCozy: 25,
    },
  },
  {
    id: "work-near-light",
    name: "Work near light",
    description: "Desk near windows, minimal visual clutter near workspace.",
    values: {
      ...DEFAULT_REQUIREMENTS,
      mustInclude: { ...baseMust() },
      optionalInclude: { ...baseOpt(), lamp: true },
      walkwayMinCm: 75,
      doorClearance: true,
      windowAccess: true,
      bedAgainstWall: "prefer",
      flowVsStorage: 45,
      opennessVsCozy: 50,
    },
  },
  {
    id: "max-storage",
    name: "Max storage",
    description: "Storage anywhere it fits; paths can be tight.",
    values: {
      ...DEFAULT_REQUIREMENTS,
      mustInclude: { ...baseMust() },
      optionalInclude: { ...baseOpt(), nightstand: true },
      walkwayMinCm: 60,
      doorClearance: true,
      windowAccess: false,
      bedAgainstWall: "required",
      flowVsStorage: 80,
      opennessVsCozy: 70, // lean cozy
    },
  },
  {
    id: "balanced",
    name: "Balanced",
    description: "Middle-of-the-road defaults.",
    values: {
      ...DEFAULT_REQUIREMENTS,
      mustInclude: { ...baseMust() },
      optionalInclude: { ...baseOpt(), rug: true, lamp: true },
      walkwayMinCm: 75,
      doorClearance: true,
      windowAccess: true,
      bedAgainstWall: "prefer",
      flowVsStorage: 50,
      opennessVsCozy: 50,
    },
  },
];

export function findPreset(id: string | null): Preset | null {
  if (!id) return null;
  return PRESETS.find((p) => p.id === id) ?? null;
}
