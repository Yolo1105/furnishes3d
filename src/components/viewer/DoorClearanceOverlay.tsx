"use client";

import { useMemo, useEffect } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";

export function DoorClearanceOverlay() {
  const openings = useStore((s) => s.openings);

  const { line, geo, mat } = useMemo(() => {
    const doors = openings.filter((o) => o.kind === "door");
    if (doors.length === 0) return { line: null, geo: null, mat: null };

    const points: THREE.Vector3[] = [];
    for (const d of doors) {
      const cx = (d.x1 + d.x2) / 2;
      const cz = (d.z1 + d.z2) / 2;
      const doorWidth = Math.hypot(d.x2 - d.x1, d.z2 - d.z1);
      const r = Math.max(doorWidth * 0.8, 0.5);
      // Door normal direction (perpendicular to door line)
      const dx = d.x2 - d.x1, dz = d.z2 - d.z1;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;
      const baseAngle = Math.atan2(nz, nx);
      // Draw arc on both sides
      for (const side of [0, Math.PI]) {
        const segs = 16;
        for (let i = 0; i <= segs; i++) {
          const a = baseAngle + side + (i / segs) * Math.PI * 0.5 - Math.PI * 0.25;
          points.push(new THREE.Vector3(cx + Math.cos(a) * r, 0.02, cz + Math.sin(a) * r));
          if (i < segs) {
            const a2 = baseAngle + side + ((i + 1) / segs) * Math.PI * 0.5 - Math.PI * 0.25;
            points.push(new THREE.Vector3(cx + Math.cos(a2) * r, 0.02, cz + Math.sin(a2) * r));
          }
        }
      }
    }
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const mat = new THREE.LineBasicMaterial({ color: 0xcc8833, transparent: true, opacity: 0.4 });
    return { line: new THREE.LineSegments(geo, mat), geo, mat };
  }, [openings]);

  useEffect(() => () => { geo?.dispose(); mat?.dispose(); }, [geo, mat]);

  if (!line) return null;
  return <primitive object={line} />;
}
