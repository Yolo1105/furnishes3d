"use client";

import { TransformControls } from "@react-three/drei";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { findCollision } from "@/lib/collision";
import { useStore } from "@/lib/store";

export function Gizmo3D() {
  const selectedId = useStore((s) => s.selectedId);
  const item = useStore((s) => {
    if (!s.selectedId) return null;
    return s.furniture.find((f) => f.id === s.selectedId) ?? null;
  });
  const updateFurniture = useStore((s) => s.updateFurniture);
  const dragItemPosition = useStore((s) => s.dragItemPosition);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const preventCollision = useStore((s) => s.preventCollision);
  const cameraMode = useStore((s) => s.cameraMode);
  const setInteractionState = useStore((s) => s.setInteractionState);
  const interactionState = useStore((s) => s.interactionState);

  const proxyRef = useRef<THREE.Group | null>(null);
  const [proxyObject, setProxyObject] = useState<THREE.Group | null>(null);

  const setProxyRef = useCallback((node: THREE.Group | null) => {
    proxyRef.current = node;
    setProxyObject((prev) => (prev === node ? prev : node));
  }, []);

  useEffect(() => {
    if (interactionState === "dragging") return;
    if (!proxyRef.current || !item) return;
    const h = item.height ?? 0.5;
    const px = item.x;
    const py = (item.y ?? 0) + h / 2;
    const pz = item.z;
    const g = proxyRef.current.position;
    if (Math.abs(g.x - px) < 1e-5 && Math.abs(g.y - py) < 1e-5 && Math.abs(g.z - pz) < 1e-5) return;
    g.set(px, py, pz);
  }, [interactionState, item?.id, item?.x, item?.z, item?.y, item?.height]);

  if (!item || cameraMode !== "orbit") return null;

  return (
    <>
      <group ref={setProxyRef} />
      {proxyObject && (
        <TransformControls
          object={proxyObject}
          mode="translate"
          showY={false}
          size={0.8}
          onMouseDown={() => {
            pushSnapshot();
            setInteractionState("dragging");
          }}
          onObjectChange={() => {
            if (!proxyRef.current) return;
            const x = proxyRef.current.position.x;
            const z = proxyRef.current.position.z;
            if (x === item.x && z === item.z) return;

            if (preventCollision) {
              const hit = findCollision(item.id, x, z, useStore.getState().furniture);
              if (hit) {
                proxyRef.current.position.x = item.x;
                proxyRef.current.position.z = item.z;
                return;
              }
            }

            dragItemPosition(item.id, x, z);
          }}
          onMouseUp={() => {
            if (item) updateFurniture(item.id, { x: item.x, z: item.z });
            setInteractionState("selected");
          }}
        />
      )}
    </>
  );
}
