"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import { pointCollidesWithWalls } from "@/lib/collision/walls";
import { EYE_HEIGHT, WALK_SPEED, SPRINT_SPEED, BODY_RADIUS } from "@/lib/constants";

const ACCEL_TAU = 0.12;

export function WalkControls() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const keys = useRef({ w: false, a: false, s: false, d: false, shift: false });
  const velocity = useRef(new THREE.Vector3());
  const targetVel = useRef(new THREE.Vector3());
  const forward = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());

  // Auto-lock pointer on mount
  useEffect(() => {
    const dom = gl.domElement;
    const tryLock = () => {
      if (document.pointerLockElement !== dom) {
        dom.requestPointerLock?.().catch(() => {});
      }
    };
    const t = setTimeout(tryLock, 50);
    const onClick = () => tryLock();
    dom.addEventListener("click", onClick);
    return () => {
      clearTimeout(t);
      dom.removeEventListener("click", onClick);
    };
  }, [gl]);

  // Keyboard listeners
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "w" || k === "arrowup") keys.current.w = true;
      if (k === "s" || k === "arrowdown") keys.current.s = true;
      if (k === "a" || k === "arrowleft") keys.current.a = true;
      if (k === "d" || k === "arrowright") keys.current.d = true;
      if (k === "shift") keys.current.shift = true;
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "w" || k === "arrowup") keys.current.w = false;
      if (k === "s" || k === "arrowdown") keys.current.s = false;
      if (k === "a" || k === "arrowleft") keys.current.a = false;
      if (k === "d" || k === "arrowright") keys.current.d = false;
      if (k === "shift") keys.current.shift = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useFrame((_, dt) => {
    const speed = keys.current.shift ? SPRINT_SPEED : WALK_SPEED;

    // Camera-relative movement vectors
    camera.getWorldDirection(forward.current);
    forward.current.y = 0;
    forward.current.normalize();
    right.current.crossVectors(forward.current, camera.up).normalize();

    // Target velocity from input
    targetVel.current.set(0, 0, 0);
    if (keys.current.w) targetVel.current.addScaledVector(forward.current, speed);
    if (keys.current.s) targetVel.current.addScaledVector(forward.current, -speed);
    if (keys.current.d) targetVel.current.addScaledVector(right.current, speed);
    if (keys.current.a) targetVel.current.addScaledVector(right.current, -speed);

    // Smooth acceleration (from old)
    const alpha = 1 - Math.exp(-dt / ACCEL_TAU);
    velocity.current.lerp(targetVel.current, alpha);

    // Proposed new position
    const nx = camera.position.x + velocity.current.x * dt;
    const nz = camera.position.z + velocity.current.z * dt;

    // Fix #3: wall collision with sliding (from our project)
    const walls = useStore.getState().userWalls;
    if (walls.length > 0) {
      if (!pointCollidesWithWalls(nx, nz, BODY_RADIUS, walls)) {
        camera.position.x = nx;
        camera.position.z = nz;
      } else {
        // Try sliding along X only
        if (!pointCollidesWithWalls(nx, camera.position.z, BODY_RADIUS, walls)) {
          camera.position.x = nx;
        } else {
          velocity.current.x = 0;
        }
        // Try sliding along Z only
        if (!pointCollidesWithWalls(camera.position.x, nz, BODY_RADIUS, walls)) {
          camera.position.z = nz;
        } else {
          velocity.current.z = 0;
        }
      }
    } else {
      // No walls — use room bounds clamping (from old)
      camera.position.x = nx;
      camera.position.z = nz;
      const roomMeta = useStore.getState().roomMeta;
      if (roomMeta) {
        const margin = 0.3;
        if (camera.position.x < roomMeta.minX + margin) {
          camera.position.x = roomMeta.minX + margin;
          velocity.current.x = 0;
        }
        if (camera.position.x > roomMeta.maxX - margin) {
          camera.position.x = roomMeta.maxX - margin;
          velocity.current.x = 0;
        }
        if (camera.position.z < roomMeta.minZ + margin) {
          camera.position.z = roomMeta.minZ + margin;
          velocity.current.z = 0;
        }
        if (camera.position.z > roomMeta.maxZ - margin) {
          camera.position.z = roomMeta.maxZ - margin;
          velocity.current.z = 0;
        }
      }
    }

    // Smooth Y settle to eye height
    camera.position.y += (EYE_HEIGHT - camera.position.y) * Math.min(1, dt * 8);
  });

  return null;
}
