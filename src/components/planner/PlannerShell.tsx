"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect } from "react";
import * as THREE from "three";
import { Scene } from "@/components/viewer/Scene";
import { LoadingOverlay } from "@/components/viewer/LoadingOverlay";
import { KeyboardShortcuts } from "@/components/viewer/KeyboardShortcuts";
import { DoorClearanceOverlay } from "@/components/viewer/DoorClearanceOverlay";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { WebGLErrorBoundary } from "@/components/viewport/webgl-error-boundary";
import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import { useAutoSave } from "@/lib/projects/useAutoSave";
import { useRequirementsPersistence } from "@/lib/requirements-persistence";
import { usePlannerShortcuts } from "@/lib/planner-shortcuts";
import { Toaster } from "sonner";
import { PlannerTopBar } from "./PlannerTopBar";
import { PlannerLeftPanel } from "./PlannerLeftPanel";
import { PlannerRightPanel } from "./PlannerRightPanel";
import { ShortcutHints } from "./ShortcutHints";
import { DeepLinkBanner } from "./DeepLinkBanner";
import { DimensionLabels } from "./overlays/DimensionLabels";
import { WalkabilityGrid } from "./overlays/WalkabilityGrid";

// Same gamepad-poll guard the viewer uses. Harmless if it runs twice.
if (typeof window !== "undefined") {
  try {
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [],
      configurable: true,
      writable: true,
    });
  } catch {}
}

export function PlannerShell() {
  const cameraMode = useStore((s) => s.cameraMode);
  const showDimensions = usePlannerStore((s) => s.showDimensions);
  const showClearance = usePlannerStore((s) => s.showClearance);
  const showWalkability = usePlannerStore((s) => s.showWalkability);
  useAutoSave();
  useRequirementsPersistence();
  usePlannerShortcuts();

  useEffect(() => {
    const onReject = (e: PromiseRejectionEvent) => {
      if (String(e.reason ?? "").toLowerCase().includes("gamepad"))
        e.preventDefault();
    };
    window.addEventListener("unhandledrejection", onReject);
    return () => window.removeEventListener("unhandledrejection", onReject);
  }, []);

  return (
    <div
      className="flex h-full w-full flex-col"
      style={{ background: "#FDF8F3" }}
    >
      <PlannerTopBar />
      <div className="flex flex-1 overflow-hidden">
        <PlannerLeftPanel />
        <div className="relative flex-1">
          <ErrorBoundary name="planner-canvas">
            <WebGLErrorBoundary>
              <Canvas
                shadows="soft"
                camera={{ position: [8, 7, 8], fov: 75, near: 0.05, far: 100 }}
                gl={{
                  antialias: true,
                  toneMapping: THREE.ACESFilmicToneMapping,
                  toneMappingExposure: 1.0,
                  logarithmicDepthBuffer: true,
                }}
                onPointerMissed={() => useStore.getState().selectItem(null)}
                className="h-full w-full"
              >
                <Suspense fallback={null}>
                  <Scene />
                  {showDimensions && <DimensionLabels />}
                  {showClearance && <DoorClearanceOverlay />}
                  {showWalkability && <WalkabilityGrid />}
                </Suspense>
              </Canvas>
            </WebGLErrorBoundary>
          </ErrorBoundary>

          <LoadingOverlay />
          <KeyboardShortcuts />

          {cameraMode === "walk" && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/60" />
          )}
        </div>
        <PlannerRightPanel />
      </div>
      <Toaster
        position="bottom-center"
        toastOptions={{
          style: {
            background: "#FDF8F3",
            color: "#5C4A3A",
            border: "1px solid #E8DDD0",
          },
        }}
      />
      <ShortcutHints />
      <DeepLinkBanner />
    </div>
  );
}
