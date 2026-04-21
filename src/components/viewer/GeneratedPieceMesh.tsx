"use client";

/**
 * GeneratedPieceMesh — renders a real GLB mesh for Room-Director-generated
 * pieces (those with meta.glbUrl set).
 *
 * Uses @react-three/drei's useGLTF with a Suspense boundary. When the GLB
 * is loading, a colored box (same dimensions) is shown as fallback. If
 * loading fails entirely, an error boundary catches it and we keep the box.
 *
 * The GLB scene is centered in a unit box and scaled to match piece dimensions.
 * This differs from the apartment path where GLB nodes sit in their own world
 * coordinates and we just reference them.
 *
 * Polish Turn 3: GLBs now flow through `glb-cache` which stores the blob
 * in IDB with a 30-day TTL. On subsequent loads (or project reload), we
 * resolve from IDB instead of re-downloading from fal.ai. Cache is LRU-evicted
 * when it exceeds 100 MB.
 */

import { useGLTF } from "@react-three/drei";
import { Suspense, useMemo, useState, useEffect } from "react";
import * as THREE from "three";
import React from "react";
import { getOrFetchGLB } from "@/lib/glb-cache";

interface GeneratedPieceMeshProps {
  glbUrl: string;
  width: number;
  depth: number;
  height: number;
  color: string; // fallback color
}

/** The actual GLB-loading mesh. Throws (caught by Suspense) during load. */
function GLBInner({ resolvedUrl, width, depth, height }: { resolvedUrl: string; width: number; depth: number; height: number }) {
  const { scene } = useGLTF(resolvedUrl);

  // Clone so multiple instances don't share transforms
  const cloned = useMemo(() => {
    const c = scene.clone(true);
    // Compute bounding box to normalize scale
    const box = new THREE.Box3().setFromObject(c);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // Center the scene at origin
    c.position.sub(center);

    // Scale to match piece dimensions
    // Assume the GLB's X axis → width, Z → depth, Y → height
    const scaleX = size.x > 0 ? width / size.x : 1;
    const scaleZ = size.z > 0 ? depth / size.z : 1;
    const scaleY = size.y > 0 ? height / size.y : 1;

    c.scale.set(scaleX, scaleY, scaleZ);

    return c;
  }, [scene, width, depth, height]);

  return <primitive object={cloned} />;
}

/** Public component: resolves through cache, then Suspense-wraps for load. */
export function GeneratedPieceMesh({ glbUrl, width, depth, height, color }: GeneratedPieceMeshProps) {
  // Resolve the URL through the cache. Shows fallback until resolved.
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getOrFetchGLB(glbUrl)
      .then((url) => {
        if (!cancelled) setResolvedUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedUrl(glbUrl); // fall back to original URL
      });
    return () => {
      cancelled = true;
    };
  }, [glbUrl]);

  // Still resolving → show box
  if (!resolvedUrl) {
    return <FallbackBox width={width} depth={depth} height={height} color={color} />;
  }

  return (
    <ErrorBoundary fallback={<FallbackBox width={width} depth={depth} height={height} color={color} />}>
      <Suspense fallback={<FallbackBox width={width} depth={depth} height={height} color={color} />}>
        <GLBInner resolvedUrl={resolvedUrl} width={width} depth={depth} height={height} />
      </Suspense>
    </ErrorBoundary>
  );
}

function FallbackBox({ width, depth, height, color }: Omit<GeneratedPieceMeshProps, "glbUrl">) {
  return (
    <mesh>
      <boxGeometry args={[width, height, depth]} />
      <meshStandardMaterial color={color} roughness={0.6} metalness={0.1} />
    </mesh>
  );
}

// Small error boundary — React throws from useGLTF on 404/CORS; we catch and
// keep the fallback box so one broken piece doesn't break the whole scene.
class ErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: Error) {
    // swallow — the GLB failed, we keep the box
    if (typeof console !== "undefined") {
      console.warn("[GeneratedPieceMesh] GLB load failed, using fallback box:", error.message);
    }
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}
