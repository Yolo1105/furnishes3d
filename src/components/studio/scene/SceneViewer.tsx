/**
 * SceneViewer — the R3F Canvas wrapper.
 *
 * Owns:
 *   - The <Canvas> itself (WebGL context, render loop)
 *   - OrbitControls for camera manipulation
 *   - Environment HDRi (soft reflections on materials)
 *   - ContactShadows under every piece
 *   - Suspense boundary for GLB loading
 *   - Empty-state placeholder when no scene exists yet
 *
 * The actual room content (walls, floor, pieces) comes from children.
 *
 * Camera: positioned for a 3/4 view showing the room's interior. We
 * bias the camera to the south-west so the "back wall" (north) is
 * visible and the "front" (south) is near the camera.
 */

"use client";

import {
  ContactShadows,
  Environment,
  OrbitControls,
  PerspectiveCamera,
} from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense } from "react";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { PlacedPieceMesh } from "./PlacedPieceMesh";
import { RoomShellMesh } from "./RoomShellMesh";

type Props = {
  className?: string;
};

export function SceneViewer({ className = "" }: Props) {
  const scene = useDirectorSceneStore((s) => s.scene);
  const pieces = useDirectorSceneStore((s) => s.pieces);
  const selectPiece = useDirectorSceneStore((s) => s.selectPiece);

  // Camera target: room center. Position: back-and-up for a 3/4 view.
  const room = scene?.room;
  const cameraTarget: [number, number, number] = room
    ? [room.width_m / 2, room.depth_m / 2, 1.0]
    : [2, 2.5, 1];
  const cameraPosition: [number, number, number] = room
    ? [
        room.width_m * 1.3,
        -room.depth_m * 0.4,
        room.height_m * 1.5,
      ]
    : [6, -2, 4];

  return (
    <div className={`relative w-full h-full ${className}`}>
      <Canvas
        shadows
        dpr={[1, 2]}
        onPointerMissed={() => selectPiece(null)}
      >
        <PerspectiveCamera
          makeDefault
          position={cameraPosition}
          fov={50}
          near={0.1}
          far={100}
          up={[0, 0, 1]} // Z-up to match our world
        />
        <OrbitControls
          target={cameraTarget}
          maxPolarAngle={Math.PI / 2 - 0.05} // don't go below floor
          minDistance={1.5}
          maxDistance={20}
          enableDamping
          dampingFactor={0.08}
        />

        {/* HDRi environment for believable reflections */}
        <Environment preset="apartment" background={false} />

        <Suspense fallback={<LoadingIndicator />}>
          {scene ? (
            <>
              <RoomShellMesh room={scene.room} style={scene.style} />

              {/* Render each placed piece */}
              {Array.from(pieces.values()).map((piece) => (
                <PlacedPieceMesh key={piece.id} piece={piece} />
              ))}

              {/* Soft shadow plane at floor level */}
              <ContactShadows
                position={[scene.room.width_m / 2, scene.room.depth_m / 2, 0.01]}
                scale={Math.max(scene.room.width_m, scene.room.depth_m) * 1.2}
                resolution={1024}
                blur={2}
                opacity={0.4}
                far={3}
              />
            </>
          ) : (
            <EmptyStateScene />
          )}
        </Suspense>
      </Canvas>

      {/* Floating axis legend */}
      {scene && <AxisLegend />}

      {/* Empty-state HTML overlay — tells first-time users what to do */}
      {!scene && <EmptyStateOverlay />}
    </div>
  );
}

function EmptyStateOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
      <div className="bg-card/80 border-border max-w-md border px-5 py-4 backdrop-blur-sm">
        <p className="font-ui text-muted-foreground mb-1 text-[10px] uppercase tracking-wider">
          Describe a room
        </p>
        <p className="font-body text-foreground/90 text-[12px] leading-snug">
          Type a description in the left rail — something like
          <em className="text-foreground"> "a cozy Japanese bedroom with a low bed and warm lighting" </em>
          — then click <strong>Generate room</strong>.
        </p>
        <p className="font-body text-muted-foreground mt-2 text-[11px] leading-snug">
          Or pick one of the <strong>Examples</strong> below the prompt to try it out.
        </p>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------
// Empty state — shown before any generation
// ----------------------------------------------------------------------

function EmptyStateScene() {
  return (
    <>
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 5, 10]} intensity={0.8} />
      <mesh position={[2, 2.5, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[4, 5]} />
        <meshStandardMaterial color="#efe6d6" roughness={0.9} />
      </mesh>
      <mesh position={[2, 2.5, 1]} castShadow>
        <boxGeometry args={[0.6, 0.6, 0.6]} />
        <meshStandardMaterial color="#d46438" roughness={0.6} />
      </mesh>
    </>
  );
}

function LoadingIndicator() {
  return (
    <mesh>
      <sphereGeometry args={[0.2]} />
      <meshBasicMaterial color="#d46438" wireframe />
    </mesh>
  );
}

// ----------------------------------------------------------------------
// Axis legend (2D HTML overlay)
// ----------------------------------------------------------------------

function AxisLegend() {
  return (
    <div className="absolute bottom-4 left-4 text-[10px] text-muted-foreground font-mono space-y-0.5 pointer-events-none select-none">
      <div>
        <span className="text-red-500">━</span> X · east
      </div>
      <div>
        <span className="text-green-500">━</span> Y · north
      </div>
      <div>
        <span className="text-blue-500">━</span> Z · up
      </div>
    </div>
  );
}
