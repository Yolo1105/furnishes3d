/**
 * GenerateInspectViewer — single-piece R3F inspector.
 *
 * Shows one GLB in a neutral studio environment with auto-fit camera
 * via drei's <Bounds>. No room, no walls, no placement logic —
 * it's the "look at this chair" viewer.
 *
 * Mirrors furnishes_prod's GlbViewer pattern.
 */

"use client";

import {
  Bounds,
  Environment,
  OrbitControls,
  PerspectiveCamera,
  useGLTF,
} from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useMemo } from "react";
import * as THREE from "three";

type Props = {
  glbUrl: string | null;
  imageUrl?: string | null;
};

export function GenerateInspectViewer({ glbUrl, imageUrl }: Props) {
  if (!glbUrl) {
    return (
      <div className="bg-muted/30 relative flex h-full w-full items-center justify-center">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt="2D preview"
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <div className="font-body text-muted-foreground max-w-xs px-6 text-center text-xs italic">
            Pick a piece from the filmstrip below, or generate a new one
            from the left rail.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <Canvas shadows dpr={[1, 2]}>
        <PerspectiveCamera makeDefault position={[2, 1.5, 3]} fov={45} />
        <OrbitControls
          enableDamping
          dampingFactor={0.08}
          minDistance={1}
          maxDistance={20}
        />

        <Environment preset="studio" background={false} />
        <ambientLight intensity={0.25} />
        <directionalLight
          position={[5, 8, 5]}
          intensity={1.2}
          castShadow
          shadow-mapSize={[1024, 1024]}
        />

        <Suspense fallback={null}>
          <Bounds fit clip observe margin={1.2}>
            <InspectModel url={glbUrl} />
          </Bounds>
        </Suspense>

        {/* Soft ground plane */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[20, 20]} />
          <shadowMaterial transparent opacity={0.25} />
        </mesh>
      </Canvas>
    </div>
  );
}

function InspectModel({ url }: { url: string }) {
  const gltf = useGLTF(url);
  // Clone so multiple instances don't share mutation
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  // Ensure shadows
  useMemo(() => {
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).castShadow = true;
        (obj as THREE.Mesh).receiveShadow = true;
      }
    });
  }, [scene]);
  return <primitive object={scene} />;
}
