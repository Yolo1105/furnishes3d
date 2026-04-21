"use client";

import { useEffect, useState, useRef } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import { HOTSPOT_GRID_STEP } from "@/lib/constants";

// Individual hotspot with pulse animation
function HotspotRing({ position, onClick }: { position: THREE.Vector3; onClick: () => void }) {
  const ref = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);
  const phase = useRef(Math.random() * Math.PI * 2);

  useEffect(() => {
    return () => {
      if (document.body.style.cursor === "pointer") document.body.style.cursor = "default";
    };
  }, []);

  useFrame(() => {
    if (!ref.current) return;
    phase.current += 0.025;
    const pulse = 1 + Math.sin(phase.current) * 0.08;
    ref.current.scale.setScalar(pulse);
  });

  return (
    <mesh
      ref={ref}
      position={position}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={999}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); document.body.style.cursor = "pointer"; }}
      onPointerOut={() => { setHovered(false); document.body.style.cursor = "default"; }}
    >
      <circleGeometry args={[0.25, 48]} />
      <meshBasicMaterial
        color={hovered ? "#e7551a" : "#4a9eff"}
        transparent
        opacity={hovered ? 0.55 : 0.2}
        depthTest={false}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function FloorHotspots() {
  const { scene } = useThree();
  const roomMeta = useStore((s) => s.roomMeta);
  const furnitureCount = useStore((s) => s.furniture.length);
  const cameraMode = useStore((s) => s.cameraMode);
  const flyTarget = useStore((s) => s.flyTarget);
  const flyToSpot = useStore((s) => s.flyToSpot);
  const showHotspots = useStore((s) => s.showHotspots);
  const [spots, setSpots] = useState<THREE.Vector3[]>([]);

  useEffect(() => {
    if (!roomMeta || furnitureCount === 0) return;
    const raycaster = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const result: THREE.Vector3[] = [];
    const pad = 0.8;
    const step = HOTSPOT_GRID_STEP * 1.5; // Wider spacing for fewer dots

    for (let x = roomMeta.minX + pad; x <= roomMeta.maxX - pad; x += step) {
      for (let z = roomMeta.minZ + pad; z <= roomMeta.maxZ - pad; z += step) {
        raycaster.set(new THREE.Vector3(x, 3, z), down);
        const hits = raycaster.intersectObjects(scene.children, true);
        const hasFloor = hits.some(
          (h) => h.point.y < 0.5 && h.object.name !== "" && !h.object.name.startsWith("wrapper_")
        );
        if (hasFloor) result.push(new THREE.Vector3(x, 0.02, z));
      }
    }
    setSpots(result);
  }, [roomMeta, furnitureCount, scene]);

  if (!showHotspots || cameraMode !== "orbit" || flyTarget || spots.length === 0) return null;

  return (
    <group>
      {spots.map((pos, i) => (
        <HotspotRing key={i} position={pos} onClick={() => flyToSpot(pos.x, pos.z)} />
      ))}
    </group>
  );
}
