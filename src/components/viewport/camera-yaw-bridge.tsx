"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";

export function CameraYawBridge() {
  const setCameraYaw = useStore((s) => s.setCameraYaw);
  const last = useRef(0);
  const eulerRef = useRef(new THREE.Euler(0, 0, 0, "YXZ"));

  useFrame(({ camera }) => {
    eulerRef.current.setFromQuaternion(camera.quaternion, "YXZ");
    const yaw = eulerRef.current.y;
    if (Math.abs(yaw - last.current) > 0.0175) {
      last.current = yaw;
      setCameraYaw(yaw);
    }
  });

  return null;
}
