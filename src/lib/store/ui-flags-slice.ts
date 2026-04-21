import type { CameraMode } from "./types";
import type { StoreState } from "./use-store";
import { INITIAL_CAMERA_MODE } from "./initial-state";
import type * as THREE from "three";

export interface UiFlagsSlice {
  cameraMode: CameraMode;
  setCameraMode: (m: CameraMode) => void;
  gridSnap: boolean;
  wallSnap: boolean;
  preventCollision: boolean;
  showPostEffects: boolean;
  showWalls: boolean;
  showHotspots: boolean;
  showWalkTour: boolean;
  setGridSnap: (v: boolean) => void;
  setWallSnap: (v: boolean) => void;
  setPreventCollision: (v: boolean) => void;
  setShowPostEffects: (v: boolean) => void;
  setShowWalls: (v: boolean) => void;
  setShowHotspots: (v: boolean) => void;
  setShowWalkTour: (v: boolean) => void;

  // 2D plan animation
  planAnimActive: boolean;
  planAnimProgress: number;
  setPlanAnimActive: (v: boolean) => void;
  setPlanAnimProgress: (p: number) => void;

  // 2D plan rotation (0/90/180/270 degrees, purely visual)
  planRotation: 0 | 90 | 180 | 270;
  setPlanRotation: (d: 0 | 90 | 180 | 270) => void;
  cyclePlanRotation: (dir: 1 | -1) => void;
  syncPlanRotationToCamera: () => void;

  // Camera yaw bridge (written by R3F, read by plan sync)
  cameraYaw: number;
  setCameraYaw: (y: number) => void;

  // Apartment root reference (fix #8: typed, not any)
  apartmentRoot: THREE.Object3D | null;
  setApartmentRoot: (root: THREE.Object3D | null) => void;

  // Scene source — tells the renderer whether to load /apartamento.glb
  // (viewer-native scene) or render synthetic walls from roomMeta
  // (Room-Director-generated scene).
  sceneSource: "viewer" | "room-director";
  setSceneSource: (s: "viewer" | "room-director") => void;

  // Environment (from our project)
  envPreset: string;
  setEnvPreset: (preset: string) => void;
  exposure: number;
  setExposure: (v: number) => void;
  ambientIntensity: number;
  setAmbientIntensity: (v: number) => void;
  directionalIntensity: number;
  setDirectionalIntensity: (v: number) => void;

  // Camera fly-to transition (from our project)
  flyTarget: { x: number; z: number; startTime: number } | null;
  flyToSpot: (x: number, z: number) => void;
  clearFlyTarget: () => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createUiFlagsSlice = (set: Set, _get: Get): UiFlagsSlice => ({
  cameraMode: INITIAL_CAMERA_MODE,
  // Fix #22: switching away from walk mode also clears any active fly-to
  setCameraMode: (m) => {
    if (m !== "walk") {
      set({ cameraMode: m, flyTarget: null });
    } else {
      set({ cameraMode: m });
    }
  },

  gridSnap: false,
  wallSnap: true,
  preventCollision: true,
  showPostEffects: true,
  showWalls: true,
  showHotspots: false,
  showWalkTour: false,
  setGridSnap: (v) => set({ gridSnap: v }),
  setWallSnap: (v) => set({ wallSnap: v }),
  setPreventCollision: (v) => set({ preventCollision: v }),
  setShowPostEffects: (v) => set({ showPostEffects: v }),
  setShowWalls: (v) => set({ showWalls: v }),
  setShowHotspots: (v) => set({ showHotspots: v }),
  setShowWalkTour: (v) => set({ showWalkTour: v }),

  planAnimActive: false,
  planAnimProgress: 0,
  setPlanAnimActive: (v) => set({ planAnimActive: v, planAnimProgress: 0 }),
  setPlanAnimProgress: (p) => set({ planAnimProgress: p }),

  planRotation: 0,
  setPlanRotation: (d) => set({ planRotation: d }),
  cyclePlanRotation: (dir) => set((s) => {
    const seq: Array<0 | 90 | 180 | 270> = [0, 90, 180, 270];
    const idx = seq.indexOf(s.planRotation);
    const next = seq[(idx + (dir === 1 ? 1 : 3)) % 4];
    return { planRotation: next };
  }),
  syncPlanRotationToCamera: () => set((s) => {
    const deg = ((-s.cameraYaw * 180) / Math.PI) % 360;
    const snapped = Math.round(deg / 90) * 90;
    const normalized = (((snapped % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    return { planRotation: normalized };
  }),

  cameraYaw: 0,
  setCameraYaw: (y) => set({ cameraYaw: y }),

  apartmentRoot: null,
  setApartmentRoot: (root) => set({ apartmentRoot: root }),

  sceneSource: "viewer",
  setSceneSource: (s) => set({ sceneSource: s }),

  envPreset: "apartment",
  setEnvPreset: (preset) => set({ envPreset: preset }),
  exposure: 1.0,
  setExposure: (v) => set({ exposure: v }),
  ambientIntensity: 0.4,
  setAmbientIntensity: (v) => set({ ambientIntensity: v }),
  directionalIntensity: 0.5,
  setDirectionalIntensity: (v) => set({ directionalIntensity: v }),

  flyTarget: null,
  flyToSpot: (x, z) => set({ flyTarget: { x, z, startTime: performance.now() } }),
  clearFlyTarget: () => set({ flyTarget: null }),
});
