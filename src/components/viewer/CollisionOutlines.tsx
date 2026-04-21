"use client";

import React, { useMemo } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";

const EMPTY: any[] = [];

const CollisionBox = React.memo(function CollisionBox(
  { x, y, z, w, h, d }: { x: number; y: number; z: number; w: number; h: number; d: number }
) {
  const edges = useMemo(() => {
    const box = new THREE.BoxGeometry(w * 1.03, h * 1.03, d * 1.03);
    return new THREE.EdgesGeometry(box);
  }, [w, h, d]);

  return (
    <lineSegments position={[x, y + h / 2, z]} renderOrder={998}>
      <primitive object={edges} attach="geometry" />
      <lineBasicMaterial color="#cc2222" transparent opacity={0.7} depthTest={false} />
    </lineSegments>
  );
});

export function CollisionOutlines() {
  const overlappingIds = useStore((s) => s.overlappingIds);
  const furniture = useStore((s) => s.furniture);

  const items = useMemo(() => {
    if (overlappingIds.size === 0) return EMPTY;
    return furniture.filter((f) => overlappingIds.has(f.id) && f.visible && !f.isHidden);
  }, [overlappingIds, furniture]);

  if (items.length === 0) return null;

  return (
    <group>
      {items.map((f) => (
        <CollisionBox key={f.id} x={f.x} y={f.y} z={f.z} w={f.width} h={f.height} d={f.depth} />
      ))}
    </group>
  );
}
