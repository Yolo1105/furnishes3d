"use client";

import { useMemo, useEffect } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";

export function WalkPathOverlay() {
  const tourPath = useStore((s) => s.tourPath);
  const tourActive = useStore((s) => s.tourActive);

  const { line, geo, mat } = useMemo(() => {
    if (!tourActive || tourPath.length < 2) return { line: null, geo: null, mat: null };
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < tourPath.length - 1; i++) {
      points.push(new THREE.Vector3(tourPath[i].x, 0.03, tourPath[i].z));
      points.push(new THREE.Vector3(tourPath[i + 1].x, 0.03, tourPath[i + 1].z));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({ color: 0x22aa44, transparent: true, opacity: 0.6 });
    return { line: new THREE.LineSegments(geo, mat), geo, mat };
  }, [tourActive, tourPath]);

  useEffect(() => () => { geo?.dispose(); mat?.dispose(); }, [geo, mat]);

  if (!line) return null;
  return <primitive object={line} />;
}
