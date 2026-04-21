"use client";

import { Environment, OrbitControls, PointerLockControls } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useThree, useFrame } from "@react-three/fiber";
import { Apartment } from "./Apartment";
import { GeneratedApartment } from "./GeneratedApartment";
import { FurnitureMeshes } from "./FurnitureMeshes";
import { FloorHotspots } from "./FloorHotspots";
import { CameraFlyTo } from "./CameraFlyTo";
import { WalkControls } from "./WalkControls";
import { Gizmo3D } from "./Gizmo3D";
import { GradientBackground } from "./GradientBackground";
import { TourCamera } from "./TourCamera";
import { PostProcessing } from "./PostProcessing";
import { WalkPathOverlay } from "./WalkPathOverlay";
import { RotationHandle } from "./RotationHandle";
import { FrameRoomCamera } from "@/components/viewport/frame-room-camera";
import { CameraYawBridge } from "@/components/viewport/camera-yaw-bridge";
import { useStore } from "@/lib/store";

// ─── Reactive environment from store ───────────────────────────────────────

function ReactiveEnvironment() {
  const envPreset = useStore((s) => s.envPreset);
  return <Environment preset={envPreset as any} background={false} environmentIntensity={0.8} />;
}

// ─── Exposure sync ─────────────────────────────────────────────────────────

function ExposureSync() {
  const { gl } = useThree();
  const exposure = useStore((s) => s.exposure);
  useFrame(() => { gl.toneMappingExposure = exposure; });
  return null;
}

// ─── Main Scene ────────────────────────────────────────────────────────────

export function Scene() {
  const cameraMode = useStore((s) => s.cameraMode);
  const sceneSource = useStore((s) => s.sceneSource);
  const roomMeta = useStore((s) => s.roomMeta);
  const interactionState = useStore((s) => s.interactionState);
  const tourActive = useStore((s) => s.tourActive);
  const flyTarget = useStore((s) => s.flyTarget);
  const ambientIntensity = useStore((s) => s.ambientIntensity);
  const directionalIntensity = useStore((s) => s.directionalIntensity);
  const [apartmentRoot, setApartmentRoot] = useState<THREE.Object3D | null>(null);
  const setApartmentRootInStore = useStore((s) => s.setApartmentRoot);

  const handleApartmentReady = useCallback((root: THREE.Object3D) => {
    setApartmentRoot(root);
    setApartmentRootInStore(root);
  }, [setApartmentRootInStore]);

  const orbitRef = useRef<OrbitControlsImpl | null>(null);

  // Disable orbit during drag, tour, and fly-to
  useEffect(() => {
    if (orbitRef.current) {
      orbitRef.current.enabled =
        interactionState !== "dragging" && !tourActive && !flyTarget;
    }
  }, [interactionState, tourActive, flyTarget]);

  const orbitTarget = useMemo(() => {
    if (!roomMeta) return [0, 1, 0] as const;
    return [
      (roomMeta.minX + roomMeta.maxX) / 2,
      1,
      (roomMeta.minZ + roomMeta.maxZ) / 2,
    ] as const;
  }, [roomMeta?.minX, roomMeta?.maxX, roomMeta?.minZ, roomMeta?.maxZ]);

  return (
    <>
      <FrameRoomCamera />
      <CameraYawBridge />
      <GradientBackground />

      {/* Our lighting: environment-only + single soft shadow caster + ACES */}
      <ReactiveEnvironment />
      <ambientLight intensity={ambientIntensity} color="#ffffff" />
      <directionalLight
        position={[5, 10, 5]}
        intensity={directionalIntensity}
        color="#ffffff"
        castShadow
        shadow-mapSize-width={4096}
        shadow-mapSize-height={4096}
        shadow-bias={-0.0001}
      />

      {/* Apartment model + furniture extraction.
          For viewer-native scenes: load /apartamento.glb.
          For Room-Director-generated scenes: render synthetic walls. */}
      <Suspense fallback={null}>
        {sceneSource === "room-director" ? (
          <GeneratedApartment />
        ) : (
          <Apartment url="/apartamento.glb" onReady={handleApartmentReady} />
        )}
      </Suspense>

      {/* Click-to-select hit cubes + selection wireframe */}
      <FurnitureMeshes />

      {/* 3D overlays */}

      {/* Orbit mode interactions */}
      {cameraMode === "orbit" && (
        <>
          <Gizmo3D />
          <RotationHandle />
          <OrbitControls
            ref={orbitRef}
            target={orbitTarget as unknown as THREE.Vector3}
            enableDamping
            dampingFactor={0.1}
            minPolarAngle={0.1}
            maxPolarAngle={Math.PI / 2 - 0.05}
          />
        </>
      )}

      {/* Walk mode */}
      {cameraMode === "walk" && (
        <>
          <WalkControls />
          <PointerLockControls />
        </>
      )}

      {/* Floor hotspots + fly-to (visible in orbit, hidden in walk) */}
      <FloorHotspots />
      <CameraFlyTo />

      {/* Tour camera + 3D path overlay (when active) */}
      {tourActive && <TourCamera />}
      {tourActive && <WalkPathOverlay />}

      {/* Post-processing */}
      <PostProcessing />
      <ExposureSync />

      {/* Walk mode crosshair overlay is handled outside Canvas by InteriorViewer */}
    </>
  );
}
