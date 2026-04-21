"use client";

/**
 * GeneratePreview — right side of /generate page.
 *
 * Shows the scene as it builds up. Reuses interior-studio's <Scene />
 * which already handles sceneSource branching — when sceneSource is
 * "room-director", it renders <GeneratedApartment /> + <FurnitureMeshes />
 * (the latter with visible box rendering for rd: pieces).
 *
 * Simpler than viewer's full InteriorViewer because we don't need the
 * sidebars, tutorial modal, or AI panel — just the canvas.
 */

import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";
import * as THREE from "three";
import { Scene } from "@/components/viewer/Scene";
import { GradientBackground } from "@/components/viewer/GradientBackground";
import { WebGLErrorBoundary } from "@/components/viewport/webgl-error-boundary";
import { useStore } from "@/lib/store";

export function GeneratePreview() {
  const status = useStore((s) => s.generationStatus);
  const stage = useStore((s) => s.generationStage);
  const roomMeta = useStore((s) => s.roomMeta);

  return (
    <div className="relative h-full w-full">
      <WebGLErrorBoundary>
        <Canvas
          shadows
          camera={{ position: [5, 5, 5], fov: 50 }}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.0,
          }}
          style={{ background: "#FDF8F3" }}
        >
          <GradientBackground />
          <Suspense fallback={null}>
            <Scene />
          </Suspense>
        </Canvas>
      </WebGLErrorBoundary>

      {/* Overlay status for empty / in-progress states */}
      {status === "idle" && !roomMeta && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="pointer-events-auto max-w-sm rounded-lg border border-[#E8DDD0] bg-white/90 p-4 text-center shadow-sm backdrop-blur">
            <div className="mb-1 text-xs font-medium text-[#5C4A3A]">
              Generate a room
            </div>
            <div className="text-[11px] text-[#8A7461]">
              Type a description on the left and click Generate.
            </div>
          </div>
        </div>
      )}

      {(status === "starting" || status === "intent" || status === "style") && (
        <div className="pointer-events-none absolute bottom-4 left-4 rounded border border-[#E8DDD0] bg-white/90 px-3 py-2 text-[11px] shadow-sm backdrop-blur">
          {stage || "Working…"}
        </div>
      )}
    </div>
  );
}
