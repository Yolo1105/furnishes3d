"use client";

import { useRef, useCallback, useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useStore } from "@/lib/store";

const HANDLE_COLOR = "#00d4ff";
const FLOOR_PLANE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const INTERSECTION = new THREE.Vector3();

export function RotationHandle() {
  const selectedId = useStore((s) => s.selectedId);
  const item = useStore((s) => s.furniture.find((f) => f.id === s.selectedId) ?? null);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const { camera, gl } = useThree();

  const draggingRef = useRef(false);
  const startAngleRef = useRef(0);
  const startRotRef = useRef(0);

  const radius = useMemo(() => {
    if (!item) return 0.5;
    return Math.max(item.width, item.depth) / 2 + 0.2;
  }, [item?.width, item?.depth]);

  const getFloorAngle = useCallback((clientX: number, clientY: number) => {
    if (!item) return 0;
    const rect = gl.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    ray.ray.intersectPlane(FLOOR_PLANE, INTERSECTION);
    return Math.atan2(INTERSECTION.z - item.z, INTERSECTION.x - item.x);
  }, [item, camera, gl]);

  const onPointerDown = useCallback((e: THREE.Event) => {
    if (!item) return;
    (e as any).stopPropagation?.();
    draggingRef.current = true;
    pushSnapshot();
    const ev = (e as any).nativeEvent as PointerEvent;
    startAngleRef.current = getFloorAngle(ev.clientX, ev.clientY);
    startRotRef.current = item.rotation;
    gl.domElement.setPointerCapture(ev.pointerId);
  }, [item, pushSnapshot, getFloorAngle, gl]);

  useEffect(() => {
    if (!item) return;
    const el = gl.domElement;
    const onMove = (ev: PointerEvent) => {
      if (!draggingRef.current || !item) return;
      const angle = getFloorAngle(ev.clientX, ev.clientY);
      const delta = ((angle - startAngleRef.current) * 180) / Math.PI;
      const raw = startRotRef.current + delta;
      // Live preview: don't snap during drag
      // (We'll snap on release)
    };
    const onUp = (ev: PointerEvent) => {
      if (!draggingRef.current || !item) return;
      draggingRef.current = false;
      const angle = getFloorAngle(ev.clientX, ev.clientY);
      const delta = ((angle - startAngleRef.current) * 180) / Math.PI;
      const raw = startRotRef.current + delta;
      const snapped = (Math.round(raw / 90) * 90 % 360 + 360) % 360;
      updateFurniture(item.id, { rotation: snapped as 0 | 90 | 180 | 270 });
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    return () => { el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", onUp); };
  }, [item, getFloorAngle, updateFurniture, gl]);

  if (!item) return null;

  return (
    <mesh
      position={[item.x, 0.05, item.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerDown={onPointerDown}
      onPointerOver={() => { document.body.style.cursor = "grab"; }}
      onPointerOut={() => { if (!draggingRef.current) document.body.style.cursor = "default"; }}
    >
      <torusGeometry args={[radius, 0.04, 8, 48]} />
      <meshBasicMaterial color={HANDLE_COLOR} transparent opacity={0.5} depthTest={false} side={THREE.DoubleSide} />
    </mesh>
  );
}
