/**
 * ArrangeRoomScene — R3F scene for the Arrange tab.
 *
 * Renders a simple room shell (floor + back wall + side walls) matching
 * furnishes_prod's RoomFurnitureScene, and places the selected catalog
 * pieces via cloned GLBs.
 *
 * Click-to-select, drag-to-move (floor-plane projection), wall clamping.
 */

"use client";

import {
  Bounds,
  Environment,
  OrbitControls,
  PerspectiveCamera,
  useGLTF,
} from "@react-three/drei";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { Suspense, useCallback, useMemo, useRef } from "react";
import * as THREE from "three";
import type {
  ArrangedPlacement,
  CatalogPiece,
  EnvPreset,
} from "@/lib/studio/studio-types";
import { envToDreiPreset } from "@/lib/studio/studio-types";

type Props = {
  widthM: number;
  depthM: number;
  environment: EnvPreset;
  catalog: CatalogPiece[];
  placements: ArrangedPlacement[];
  selectedPieceId: string | null;
  onSelectPiece: (id: string | null) => void;
  onUpdatePosition: (
    pieceId: string,
    x: number,
    z: number,
    rotationY?: number
  ) => void;
};

export function ArrangeRoomScene(props: Props) {
  const envPreset = envToDreiPreset(props.environment);
  const wallColor = WALL_COLORS[props.environment];
  const floorColor = FLOOR_COLORS[props.environment];

  return (
    <div className="relative h-full w-full">
      <Canvas
        shadows
        dpr={[1, 2]}
        onPointerMissed={() => props.onSelectPiece(null)}
      >
        <PerspectiveCamera
          makeDefault
          position={[props.widthM * 0.9, props.depthM * 0.9, props.widthM * 1.1]}
          fov={45}
        />
        <OrbitControls
          target={[0, props.depthM * 0.4, 0]}
          enableDamping
          dampingFactor={0.08}
          maxPolarAngle={Math.PI / 2 - 0.02}
          minDistance={1.5}
          maxDistance={30}
        />

        <Environment preset={envPreset} background={false} />
        <ambientLight intensity={0.4} />
        <directionalLight
          position={[props.widthM, 6, props.depthM]}
          intensity={1.0}
          castShadow
          shadow-mapSize={[1024, 1024]}
        />

        <Suspense fallback={null}>
          {/* Floor */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[props.widthM, props.depthM]} />
            <meshStandardMaterial color={floorColor} roughness={0.85} />
          </mesh>

          {/* Back wall (north, -z) */}
          <Wall
            w={props.widthM}
            d={props.depthM}
            color={wallColor}
            side="back"
          />
          {/* Side walls — optional, subtle */}
          <Wall w={props.widthM} d={props.depthM} color={wallColor} side="left" />
          <Wall
            w={props.widthM}
            d={props.depthM}
            color={wallColor}
            side="right"
          />

          {/* Placed pieces */}
          {props.placements.map((placement) => {
            const piece = props.catalog.find(
              (c) => c.id === placement.pieceId
            );
            if (!piece || !piece.providerGlbUrl) return null;
            return (
              <PlacedPiece
                key={placement.pieceId}
                placement={placement}
                piece={piece}
                roomWidthM={props.widthM}
                roomDepthM={props.depthM}
                selected={props.selectedPieceId === placement.pieceId}
                onSelect={() => props.onSelectPiece(placement.pieceId)}
                onUpdate={(x, z, rotY) =>
                  props.onUpdatePosition(placement.pieceId, x, z, rotY)
                }
              />
            );
          })}
        </Suspense>
      </Canvas>
    </div>
  );
}

// ======================================================================
// Walls
// ======================================================================

function Wall({
  w,
  d,
  color,
  side,
}: {
  w: number;
  d: number;
  color: string;
  side: "back" | "left" | "right";
}) {
  const h = Math.min(2.8, d * 0.9);
  const pos: [number, number, number] =
    side === "back"
      ? [0, h / 2, -d / 2 + 0.01]
      : side === "left"
        ? [-w / 2 + 0.01, h / 2, 0]
        : [w / 2 - 0.01, h / 2, 0];
  const rot: [number, number, number] =
    side === "back"
      ? [0, 0, 0]
      : side === "left"
        ? [0, Math.PI / 2, 0]
        : [0, -Math.PI / 2, 0];
  const size: [number, number] = side === "back" ? [w, h] : [d, h];
  return (
    <mesh position={pos} rotation={rot} receiveShadow>
      <planeGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={0.9}
        side={side === "back" ? THREE.FrontSide : THREE.DoubleSide}
      />
    </mesh>
  );
}

// ======================================================================
// Placed piece (with drag)
// ======================================================================

function PlacedPiece({
  placement,
  piece,
  roomWidthM,
  roomDepthM,
  selected,
  onSelect,
  onUpdate,
}: {
  placement: ArrangedPlacement;
  piece: CatalogPiece;
  roomWidthM: number;
  roomDepthM: number;
  selected: boolean;
  onSelect: () => void;
  onUpdate: (x: number, z: number, rotationY?: number) => void;
}) {
  const gltf = useGLTF(piece.providerGlbUrl ?? "");
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  const groupRef = useRef<THREE.Group>(null);
  const { gl } = useThree();

  // Normalize GLB scale using bbox; aim for a max ~1.5m footprint
  const scale = useMemo(() => {
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    if (!isFinite(maxDim) || maxDim === 0) return 1;
    // Normalize so the largest dimension is ~0.9m by default
    return 0.9 / maxDim;
  }, [scene]);

  // Drag state
  const dragPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), []);
  const dragOffset = useRef(new THREE.Vector3());
  const dragging = useRef(false);

  const onPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      onSelect();
      dragging.current = true;
      const hit = new THREE.Vector3();
      e.ray.intersectPlane(dragPlane, hit);
      dragOffset.current.set(
        hit.x - placement.x,
        0,
        hit.z - placement.z
      );
      gl.domElement.style.cursor = "grabbing";
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
    },
    [onSelect, dragPlane, placement.x, placement.z, gl]
  );

  const onPointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!dragging.current) return;
      e.stopPropagation();
      const hit = new THREE.Vector3();
      if (!e.ray.intersectPlane(dragPlane, hit)) return;

      // Clamp to room bounds (with a small margin)
      const halfW = roomWidthM / 2 - 0.3;
      const halfD = roomDepthM / 2 - 0.3;
      const x = Math.min(Math.max(hit.x - dragOffset.current.x, -halfW), halfW);
      const z = Math.min(Math.max(hit.z - dragOffset.current.z, -halfD), halfD);

      if (groupRef.current) {
        groupRef.current.position.set(x, 0, z);
      }
    },
    [dragPlane, roomWidthM, roomDepthM]
  );

  const onPointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!dragging.current) return;
      dragging.current = false;
      e.stopPropagation();
      gl.domElement.style.cursor = "";
      (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);

      if (groupRef.current) {
        const p = groupRef.current.position;
        onUpdate(p.x, p.z, placement.rotationY);
      }
    },
    [gl, onUpdate, placement.rotationY]
  );

  return (
    <group
      ref={groupRef}
      position={[placement.x, 0, placement.z]}
      rotation={[0, placement.rotationY, 0]}
      onPointerOver={(e) => {
        e.stopPropagation();
        if (!dragging.current) gl.domElement.style.cursor = "grab";
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        if (!dragging.current) gl.domElement.style.cursor = "";
      }}
    >
      <group scale={scale}>
        <primitive object={scene} />
      </group>

      {/* Invisible drag handle */}
      <mesh
        position={[0, 0.5, 0]}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Selection ring on the floor */}
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
          <ringGeometry args={[0.55, 0.65, 48]} />
          <meshBasicMaterial color="#f24a12" transparent opacity={0.8} />
        </mesh>
      )}
    </group>
  );
}

// ======================================================================
// Per-environment palette
// ======================================================================

const WALL_COLORS: Record<EnvPreset, string> = {
  morning: "#f5ede0",
  studio: "#ffffff",
  golden: "#f5d9b0",
  night: "#2a1f18",
  clean: "#ffffff",
};

const FLOOR_COLORS: Record<EnvPreset, string> = {
  morning: "#d4c5b0",
  studio: "#e8dcc5",
  golden: "#e8c89a",
  night: "#4a3e30",
  clean: "#ebe0d0",
};
