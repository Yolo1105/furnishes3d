"use client";

import { useRef } from "react";
import { useThree, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import { EYE_HEIGHT, FLY_DURATION_MS } from "@/lib/constants";

export function CameraFlyTo() {
  const { camera } = useThree();
  const flyTarget = useStore((s) => s.flyTarget);
  const clearFlyTarget = useStore((s) => s.clearFlyTarget);
  const setCameraMode = useStore((s) => s.setCameraMode);
  const setWalkTeleportTarget = useStore((s) => s.setWalkTeleportTarget);
  const startPos = useRef(new THREE.Vector3());
  const started = useRef(false);

  useFrame(() => {
    if (!flyTarget) {
      started.current = false;
      return;
    }

    if (!started.current) {
      started.current = true;
      startPos.current.copy(camera.position);
    }

    const elapsed = performance.now() - flyTarget.startTime;
    const t = Math.min(elapsed / FLY_DURATION_MS, 1);
    // Ease-in-out cubic
    const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    camera.position.x = startPos.current.x + (flyTarget.x - startPos.current.x) * ease;
    camera.position.z = startPos.current.z + (flyTarget.z - startPos.current.z) * ease;
    camera.position.y = startPos.current.y + (EYE_HEIGHT - startPos.current.y) * ease;

    // Gradually look toward destination
    if (t < 1) {
      const lookTarget = new THREE.Vector3(flyTarget.x, EYE_HEIGHT, flyTarget.z - 1);
      const currentLook = new THREE.Vector3();
      camera.getWorldDirection(currentLook);
      currentLook.add(camera.position);
      currentLook.lerp(lookTarget, ease * 0.3);
      camera.lookAt(currentLook);
    }

    // Animation complete → switch to walk mode
    if (t >= 1) {
      camera.position.set(flyTarget.x, EYE_HEIGHT, flyTarget.z);
      setWalkTeleportTarget({ x: flyTarget.x, z: flyTarget.z });
      clearFlyTarget();
      setCameraMode("walk");
    }
  });

  return null;
}
