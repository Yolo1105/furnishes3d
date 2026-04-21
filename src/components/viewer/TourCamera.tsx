"use client";
// Phase C — TourCamera with per-waypoint pause + look-at support.
// Path-position is derived from tourProgress as before, but when the camera
// enters the zone of a waypoint that has pauseSeconds > 0, we freeze
// progress advancement for that duration before resuming. When a waypoint
// has lookAtX/lookAtZ, the camera's look-target interpolates toward that
// authored point while near the waypoint.

import { useFrame, useThree } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";

import { EYE_HEIGHT } from "@/lib/constants";
/** How close (in path-index space) a waypoint has to be for pause to trigger. */
const PAUSE_TRIGGER_EPS = 0.005;
/** Blend radius for lookAt: how much of the path (in normalized t) before
 * and after a waypoint does the authored look-at exert influence. */
const LOOKAT_BLEND_RADIUS = 0.06;

export function TourCamera() {
  const camera = useThree((s) => s.camera);
  const lookTarget = useRef(new THREE.Vector3());
  // Track which waypoint index we've already paused at, to avoid re-pausing
  // when the user seeks backward and forward across the same waypoint.
  const pausedAtIdx = useRef<Set<number>>(new Set());
  // Current pause countdown in seconds, or 0 when not paused.
  const pauseRemaining = useRef(0);
  // Reset pause tracking whenever tour (re)starts — detect via tourProgress drop.
  const lastProgress = useRef(0);

  useFrame((_, dt) => {
    const s = useStore.getState();
    if (!s.tourActive || s.tourPath.length < 2) return;

    // Detect tour restart/seek-backward: clear pause history so old
    // waypoint pauses can trigger again on this new pass.
    if (s.tourProgress < lastProgress.current - 0.05) {
      pausedAtIdx.current.clear();
      pauseRemaining.current = 0;
    }
    lastProgress.current = s.tourProgress;

    const path = s.tourPath;
    const segCount = path.length - 1;
    const t = Math.max(0, Math.min(1, s.tourProgress));
    const scaled = t * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(scaled));
    const localT = scaled - segIdx;

    // Schedule lookup: find the waypoint (if any) whose pathIdx we're at.
    const schedule = s.tourSchedule;
    // Which waypoint corresponds to the CURRENT path index (segment start)?
    const wpAtSegStart = schedule.find((w) => w.pathIdx === segIdx);
    // Pause trigger: if localT is very small (just arrived at a waypoint),
    // the waypoint has positive pause, and we haven't paused here yet.
    if (
      s.tourPlaying &&
      pauseRemaining.current <= 0 &&
      wpAtSegStart &&
      (wpAtSegStart.pauseSeconds ?? 0) > 0 &&
      localT < PAUSE_TRIGGER_EPS &&
      !pausedAtIdx.current.has(segIdx)
    ) {
      pauseRemaining.current = wpAtSegStart.pauseSeconds;
      pausedAtIdx.current.add(segIdx);
    }

    // Advance: either count down the pause, or advance progress.
    if (s.tourPlaying) {
      if (pauseRemaining.current > 0) {
        pauseRemaining.current = Math.max(0, pauseRemaining.current - dt);
      } else {
        const delta = dt / s.tourDurationSec;
        const next = t + delta;
        if (next >= 1) {
          s.setTourProgress(1);
          s.pauseTour();
        } else {
          s.setTourProgress(next);
        }
      }
    }

    // Position on path (smoothstep-eased within segment).
    const a = path[segIdx], b = path[segIdx + 1];
    const eased = localT * localT * (3 - 2 * localT);
    const px = a.x + (b.x - a.x) * eased;
    const pz = a.z + (b.z - a.z) * eased;

    // Default look-ahead target.
    const lookAhead = path[Math.min(path.length - 1, segIdx + 2)] ?? b;
    let lookX = lookAhead.x;
    let lookZ = lookAhead.z;

    // Authored look-at blend: if we're near a waypoint with lookAt, blend.
    // Find the nearest scheduled waypoint in [segIdx-1, segIdx+1] range.
    const nearBy = schedule.find(
      (w) =>
        w.lookAtX !== undefined &&
        w.lookAtZ !== undefined &&
        Math.abs(w.pathIdx - (segIdx + localT)) < LOOKAT_BLEND_RADIUS * segCount
    );
    if (nearBy) {
      // Distance in normalized t from the waypoint.
      const wpT = nearBy.pathIdx / segCount;
      const delta = Math.abs(t - wpT);
      const influence = Math.max(0, 1 - delta / LOOKAT_BLEND_RADIUS); // 1 at wp, 0 at edge
      lookX = lookX + (nearBy.lookAtX! - lookX) * influence;
      lookZ = lookZ + (nearBy.lookAtZ! - lookZ) * influence;
    }

    camera.position.set(px, EYE_HEIGHT, pz);
    lookTarget.current.set(lookX, EYE_HEIGHT * 0.9, lookZ);
    camera.lookAt(lookTarget.current);
  });

  return null;
}
