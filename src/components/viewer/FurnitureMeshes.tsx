"use client";

import React, { useMemo, useCallback } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import type { FurnitureItem } from "@/lib/store";
import { GeneratedPieceMesh } from "./GeneratedPieceMesh";

export function FurnitureMeshes() {
  const furniture = useStore((s) => s.furniture);
  const selectedId = useStore((s) => s.selectedId);
  const hoveredId = useStore((s) => s.hoveredId);
  const selectItem = useStore((s) => s.selectItem);
  const setHoveredId = useStore((s) => s.setHoveredId);

  return (
    <group>
      {furniture.map((f) => (
        <HitCube
          key={f.id}
          item={f}
          selected={f.id === selectedId}
          hovered={f.id === hoveredId}
          onSelect={selectItem}
          onHover={setHoveredId}
        />
      ))}
    </group>
  );
}

interface HitCubeProps {
  item: FurnitureItem;
  selected: boolean;
  hovered: boolean;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
}

const HitCube = React.memo(function HitCube({ item, selected, hovered, onSelect, onHover }: HitCubeProps) {
  const h = item.height;
  const cy = item.y + h / 2;

  const handleClick = useCallback((e: THREE.Event) => {
    (e as any).stopPropagation();
    onSelect(item.id);
  }, [item.id, onSelect]);

  const handlePointerOver = useCallback((e: THREE.Event) => {
    (e as any).stopPropagation();
    onHover(item.id);
    document.body.style.cursor = "pointer";
  }, [item.id, onHover]);

  const handlePointerOut = useCallback(() => {
    onHover(null);
    document.body.style.cursor = "default";
  }, [onHover]);

  if (!item.visible || item.isHidden) return null;

  // Room-Director-generated pieces need a visible mesh because there's
  // no apartment GLB providing the actual geometry (unlike the viewer's
  // /apartamento.glb where HitCube is truly invisible).
  const meta = item.meta as { source?: string; glbUrl?: string } | undefined;
  const isGenerated = meta?.source === "room-director";
  const hasGlb = !!meta?.glbUrl;
  const rotationY = (-item.rotation * Math.PI) / 180;

  return (
    <group position={[item.x, cy, item.z]} rotation={[0, rotationY, 0]}>
      {/* Visual body. Three cases:
          - Generated + has GLB URL: load real mesh via useGLTF (with fallback box)
          - Generated, no GLB yet (pre-piece_ready): colored box
          - Viewer-native: invisible hit cube (apartment GLB provides geometry) */}
      <mesh onClick={handleClick} onPointerOver={handlePointerOver} onPointerOut={handlePointerOut}>
        <boxGeometry args={[item.width, h, item.depth]} />
        {isGenerated && !hasGlb ? (
          <meshStandardMaterial color={item.color} roughness={0.6} metalness={0.1} />
        ) : (
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        )}
      </mesh>
      {isGenerated && hasGlb && (
        <GeneratedPieceMesh
          glbUrl={meta!.glbUrl!}
          width={item.width}
          depth={item.depth}
          height={h}
          color={item.color}
        />
      )}
      {(selected || hovered) && (
        <mesh>
          <boxGeometry args={[item.width * 1.02, h * 1.02, item.depth * 1.02]} />
          <meshBasicMaterial
            color={selected ? "#4a9eff" : "#ffffff"}
            wireframe transparent
            opacity={selected ? 0.9 : 0.45}
            depthTest={false}
          />
        </mesh>
      )}
    </group>
  );
}, (prev, next) => {
  // Only re-render if these specific props changed
  return (
    prev.item.x === next.item.x &&
    prev.item.y === next.item.y &&
    prev.item.z === next.item.z &&
    prev.item.width === next.item.width &&
    prev.item.height === next.item.height &&
    prev.item.depth === next.item.depth &&
    prev.item.visible === next.item.visible &&
    prev.item.isHidden === next.item.isHidden &&
    prev.selected === next.selected &&
    prev.hovered === next.hovered
  );
});
