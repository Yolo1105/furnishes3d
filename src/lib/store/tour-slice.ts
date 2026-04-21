import type { Waypoint } from "./types";
import type { StoreState } from "./use-store";
import { INITIAL_TOUR_DURATION_SEC } from "./initial-state";

export interface TourSlice {
  tourProgress: number;
  tourActive: boolean;
  tourPlaying: boolean;
  tourDurationSec: number;
  tourPath: Array<{ x: number; z: number }>;
  tourSchedule: Array<{
    pathIdx: number;
    pauseSeconds: number;
    lookAtX?: number;
    lookAtZ?: number;
    label?: string;
  }>;
  walkTeleportTarget: { x: number; z: number } | null;
  setWalkTeleportTarget: (p: { x: number; z: number } | null) => void;
  startTour: (
    path: Array<{ x: number; z: number }>,
    schedule?: Array<{ pathIdx: number; pauseSeconds: number; lookAtX?: number; lookAtZ?: number; label?: string }>,
    durationSec?: number,
  ) => void;
  pauseTour: () => void;
  resumeTour: () => void;
  stopTour: () => void;
  seekTour: (t: number) => void;
  setTourProgress: (t: number) => void;
  customWaypoints: Waypoint[];
  waypointMode: boolean;
  editingWaypointId: string | null;
  lookAtArmedWaypointId: string | null;
  setWaypointMode: (v: boolean) => void;
  setEditingWaypointId: (id: string | null) => void;
  setLookAtArmedWaypointId: (id: string | null) => void;
  addWaypoint: (partial: Partial<Waypoint>) => void;
  updateWaypoint: (id: string, patch: Partial<Waypoint>) => void;
  deleteWaypoint: (id: string) => void;
  reorderWaypoints: (fromIdx: number, toIdx: number) => void;
  clearWaypoints: () => void;
  setCustomWaypoints: (w: Waypoint[]) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createTourSlice = (set: Set, get: Get): TourSlice => ({
  tourProgress: 0,
  tourActive: false,
  tourPlaying: false,
  tourDurationSec: INITIAL_TOUR_DURATION_SEC,
  tourPath: [],
  tourSchedule: [],
  walkTeleportTarget: null,
  setWalkTeleportTarget: (p) => set({ walkTeleportTarget: p }),
  startTour: (path, schedule, durationSec) => set({
    tourActive: true,
    tourPlaying: true,
    tourProgress: 0,
    tourPath: path,
    tourSchedule: schedule ?? [],
    tourDurationSec: durationSec ?? INITIAL_TOUR_DURATION_SEC,
    showWalkTour: true,
  }),
  pauseTour: () => set({ tourPlaying: false }),
  resumeTour: () => set({ tourPlaying: true }),
  stopTour: () => set({
    tourActive: false, tourPlaying: false, tourProgress: 0,
    tourSchedule: [], showWalkTour: false,
  }),
  seekTour: (t) => set({ tourProgress: Math.max(0, Math.min(1, t)) }),
  setTourProgress: (v) => set({ tourProgress: Math.max(0, Math.min(1, v)) }),
  customWaypoints: [],
  waypointMode: false,
  editingWaypointId: null,
  lookAtArmedWaypointId: null,
  setWaypointMode: (v) => set({
    waypointMode: v,
    editingWaypointId: v ? get().editingWaypointId : null,
    lookAtArmedWaypointId: null,
  }),
  setEditingWaypointId: (id) => set({ editingWaypointId: id }),
  setLookAtArmedWaypointId: (id) => set({ lookAtArmedWaypointId: id }),
  addWaypoint: (partial) => set((s) => {
    const id = `wp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const wp: Waypoint = {
      id,
      x: partial.x ?? 0,
      z: partial.z ?? 0,
      label: partial.label,
      lookAtX: partial.lookAtX,
      lookAtZ: partial.lookAtZ,
      pauseSeconds: partial.pauseSeconds ?? 0,
    };
    return { customWaypoints: [...s.customWaypoints, wp] };
  }),
  updateWaypoint: (id, patch) => set((s) => ({
    customWaypoints: s.customWaypoints.map((w) => (w.id === id ? { ...w, ...patch } : w)),
  })),
  deleteWaypoint: (id) => set((s) => ({
    customWaypoints: s.customWaypoints.filter((w) => w.id !== id),
    editingWaypointId: s.editingWaypointId === id ? null : s.editingWaypointId,
  })),
  reorderWaypoints: (fromIdx, toIdx) => set((s) => {
    if (fromIdx === toIdx) return s;
    const next = [...s.customWaypoints];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    return { customWaypoints: next };
  }),
  clearWaypoints: () => set({ customWaypoints: [], editingWaypointId: null }),
  setCustomWaypoints: (w) => set({ customWaypoints: w }),
});
