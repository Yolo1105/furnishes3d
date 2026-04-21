"use client";

import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import * as THREE from "three";
import { Scene } from "./Scene";
import { LeftSidebar } from "./LeftSidebar";
import { RightSidebar } from "./RightSidebar";
import { UIOverlay } from "./UIOverlay";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { LoadingOverlay } from "./LoadingOverlay";
import { TourControls } from "./TourControls";
import { AIPanel } from "./AIPanel";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { WebGLErrorBoundary } from "@/components/viewport/webgl-error-boundary";
import { useStore } from "@/lib/store";
import { useAutoSave } from "@/lib/projects/useAutoSave";
import { findOverlapPairs } from "@/lib/collision/overlap";
import { TutorialModal } from "./TutorialModal";
import { ViewerWelcomeCard } from "./ViewerWelcomeCard";

if (typeof window !== "undefined") {
  try {
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [], configurable: true, writable: true,
    });
  } catch {}
}

export default function InteriorViewer() {
  const cameraMode = useStore((s) => s.cameraMode);
  useAutoSave();

  useEffect(() => {
    const onReject = (e: PromiseRejectionEvent) => {
      if (String(e.reason ?? "").toLowerCase().includes("gamepad")) e.preventDefault();
    };
    window.addEventListener("unhandledrejection", onReject);
    return () => window.removeEventListener("unhandledrejection", onReject);
  }, []);

  return (
    <div className="flex h-full w-full" style={{ background: "#FDF8F3" }}>
      <LeftSidebar />
      <div className="relative flex-1">
        <ErrorBoundary name="viewer-canvas">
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
              </Suspense>
            </Canvas>
          </WebGLErrorBoundary>
        </ErrorBoundary>

        <LoadingOverlay />
        <UIOverlay />
        <TourControls />
        <AIPanel />
        <KeyboardShortcuts />
        <OverlapBanner />
        <ViewerWelcomeCard />

        {cameraMode === "walk" && (
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/60" />
        )}
      </div>
      <RightSidebar />
      <TutorialModal />
    </div>
  );
}

function OverlapBanner() {
  const overlappingIds = useStore((s) => s.overlappingIds);
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pairs, setPairs] = useState<Array<{ aLabel: string; bLabel: string }>>([]);

  const count = overlappingIds.size;
  useEffect(() => { setDismissed(false); setExpanded(false); setPairs([]); }, [count]);

  const handleExpand = () => {
    if (!expanded && pairs.length === 0 && count > 0) {
      // Compute pairs lazily only when expanding
      const furniture = useStore.getState().furniture;
      setPairs(findOverlapPairs(furniture));
    }
    setExpanded(!expanded);
  };

  if (count === 0 || dismissed) return null;

  return (
    <div className="pointer-events-auto absolute"
      style={{ top: 56, left: "50%", transform: "translateX(-50%)", zIndex: 30 }}>
      <div className="rounded-lg border shadow-lg"
        style={{ background: "#FDF8F3", borderColor: "#E8DDD0", minWidth: 200, maxWidth: 340 }}>
        <div className="flex items-center gap-2 px-3 py-2" style={{ cursor: "pointer" }}
          onClick={handleExpand}>
          <span style={{ fontSize: 12, color: "#B04A2A", fontWeight: 500 }}>
            ⚠ {count} item{count > 1 ? "s" : ""} overlapping
            {pairs.length > 0 && <span style={{ fontSize: 10, color: "#ADA093" }}> · {pairs.length} pair{pairs.length > 1 ? "s" : ""}</span>}
          </span>
          <button onClick={(e) => { e.stopPropagation(); setDismissed(true); }}
            className="no-focus-ring ml-auto rounded p-0.5 hover:bg-[#F5ECE2]"
            style={{ color: "#ADA093", fontSize: 10 }}>✕</button>
        </div>
        {expanded && pairs.length > 0 && (
          <div className="border-t px-3 py-2" style={{ borderColor: "#E8DDD0", maxHeight: 150, overflowY: "auto" }}>
            {pairs.slice(0, 8).map((p, i) => (
              <div key={i} style={{ fontSize: 10, color: "#5C4A3A", padding: "2px 0" }}>
                <span style={{ color: "#B04A2A" }}>↔</span> {p.aLabel} <span style={{ color: "#ADA093" }}>&</span> {p.bLabel}
              </div>
            ))}
            {pairs.length > 8 && (
              <div style={{ fontSize: 10, color: "#ADA093", marginTop: 4 }}>
                + {pairs.length - 8} more pair{pairs.length - 8 > 1 ? "s" : ""}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
