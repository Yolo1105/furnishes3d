"use client";

import { useEffect, useMemo, useRef } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import type { FurnitureItem, WallSegment, RoomMeta } from "@/lib/store/types";
import { normalizeScene } from "@/lib/ingest/sceneNormalizer";
import {
  isFurnitureName, isExcludedItem, extractItemPrefix,
  makeLabel, classifyShape,
} from "@/lib/ingest/extractItemPrefix";
import { getDisplayName } from "@/lib/ingest/displayNames";
import { WALL_SLICE_Y, WALL_MIN_SEGMENT_LENGTH, COLORS } from "@/lib/constants";
import { log } from "@/lib/debug";

// ─── Deterministic color from item id (fix #20) ───────────────────────────

const PALETTE = [
  "#6B8DD6", "#D6856B", "#6BD69F", "#D6C86B", "#8B6BD6",
  "#D66B8D", "#6BD6D0", "#A0D66B", "#D6A06B", "#6B9FD6",
  "#C46BD6", "#6BD672", "#D6D06B", "#6B6FD6", "#D66BC4",
];

function itemColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function collectMeshes(node: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  node.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
  });
  return meshes;
}

// ─── Component ─────────────────────────────────────────────────────────────

interface Props {
  url: string;
  onReady?: (root: THREE.Object3D) => void;
}

export function Apartment({ url, onReady }: Props) {
  const { scene } = useGLTF(url);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const extractedFor = useRef<string | null>(null);

  const root = useMemo(() => {
    const clone = scene.clone(true);

    // Normalize: Y floor-snap + unit detection
    const result = normalizeScene(clone);
    log.info(`[Apartment] Normalized: ${result.detectedUnit}, scale=${result.scale}`);

    // Enable shadows on all meshes (from old)
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });

    // Fix z-fighting: apply incremental polygon offset to ALL meshes.
    // Coplanar surfaces (glass flush against walls, material sub-meshes of
    // the same furniture piece) get different depth offsets so the GPU never
    // flickers between them.
    let meshIdx = 0;
    clone.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.name || "").toLowerCase();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        // Clone material so offset doesn't bleed across shared materials
        const cloned = mat.clone();
        cloned.polygonOffset = true;
        // Structure/glass get stronger offset; furniture gets mild incremental
        if (
          name.includes("glass") || name.includes("mirror") ||
          name.includes("ceramic") ||
          name.startsWith("1_") || name.startsWith("2_") || name.startsWith("3_")
        ) {
          cloned.polygonOffsetFactor = 4;
          cloned.polygonOffsetUnits = 4;
        } else {
          // Incremental offset per mesh prevents sub-mesh z-fighting
          cloned.polygonOffsetFactor = 1 + (meshIdx % 3) * 0.5;
          cloned.polygonOffsetUnits = 1 + (meshIdx % 3) * 0.5;
        }
        if (cloned.transparent) cloned.depthWrite = false;
        mesh.material = cloned;
      }
      meshIdx++;
    });

    return clone;
  }, [scene]);

  useEffect(() => {
    // Fix #21: key on root.uuid, not boolean flag
    if (extractedFor.current === root.uuid) return;
    extractedFor.current = root.uuid;

    root.updateMatrixWorld(true);

    // ─── Room meta ───
    const fullBox = new THREE.Box3().setFromObject(root);
    const roomMeta: RoomMeta = {
      minX: fullBox.min.x, maxX: fullBox.max.x,
      minZ: fullBox.min.z, maxZ: fullBox.max.z,
      minY: fullBox.min.y, maxY: fullBox.max.y,
      width: fullBox.max.x - fullBox.min.x,
      depth: fullBox.max.z - fullBox.min.z,
      height: fullBox.max.y - fullBox.min.y,
    };
    useStore.getState().setRoomMeta(roomMeta);

    // ─── Find furniture root node ───
    let furnitureRoot: THREE.Object3D = root;
    while (furnitureRoot.children.length === 1) {
      furnitureRoot = furnitureRoot.children[0];
    }
    log.info(`[Apartment] furnitureRoot: "${furnitureRoot.name}" with ${furnitureRoot.children.length} children`);

    // ─── Group meshes by item prefix ───
    interface FurnitureGroup {
      parentNode: THREE.Object3D;
      itemPrefix: string;
      meshes: THREE.Mesh[];
    }

    const allGroups: FurnitureGroup[] = [];
    for (const topChild of furnitureRoot.children) {
      const meshes = collectMeshes(topChild);
      if (meshes.length === 0) continue;

      const prefixMap = new Map<string, THREE.Mesh[]>();
      for (const mesh of meshes) {
        const name = mesh.name || "";
        if (!name || !isFurnitureName(name)) continue;
        const prefix = extractItemPrefix(name);
        if (!prefixMap.has(prefix)) prefixMap.set(prefix, []);
        prefixMap.get(prefix)!.push(mesh);
      }

      for (const [prefix, groupMeshes] of prefixMap) {
        if (!isFurnitureName(prefix)) continue;
        if (isExcludedItem(prefix)) {
          log.info(`[Apartment] Excluding: "${prefix}" (${groupMeshes.length} meshes)`);
          continue;
        }
        allGroups.push({ parentNode: topChild, itemPrefix: prefix, meshes: groupMeshes });
      }
    }

    log.info(`[Apartment] Found ${allGroups.length} furniture groups`);

    // ─── Instance counting for duplicates ───
    const prefixInstanceCount = new Map<string, number>();
    for (const g of allGroups) {
      prefixInstanceCount.set(g.itemPrefix, (prefixInstanceCount.get(g.itemPrefix) || 0) + 1);
    }
    const prefixInstanceIdx = new Map<string, number>();

    // ─── Build FurnitureItems ───
    const claimedMeshes = new Set<THREE.Mesh>();
    const items: FurnitureItem[] = [];

    for (const group of allGroups) {
      const available = group.meshes.filter((m) => !claimedMeshes.has(m));
      if (available.length === 0) continue;
      available.forEach((m) => claimedMeshes.add(m));

      // Pre-attach bbox for wrapper positioning
      const preBox = new THREE.Box3();
      for (const mesh of available) preBox.expandByObject(mesh);
      const preCenter = preBox.getCenter(new THREE.Vector3());

      // Instance tracking
      const instanceCount = prefixInstanceCount.get(group.itemPrefix) || 1;
      const instanceIdx = prefixInstanceIdx.get(group.itemPrefix) || 0;
      prefixInstanceIdx.set(group.itemPrefix, instanceIdx + 1);

      // Create wrapper
      const wrapper = new THREE.Group();
      wrapper.name = `wrapper_${group.itemPrefix}_${instanceIdx}`;
      wrapper.position.set(preCenter.x, preBox.min.y, preCenter.z);
      root.add(wrapper);

      for (const mesh of available) wrapper.attach(mesh);

      // Recompute bbox after attach for accurate final positions
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrapper);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());

      wrapper.position.set(center.x, box.min.y, center.z);
      root.updateMatrixWorld(true);

      // Drift warning (from old FurnitureLoader)
      const drift = Math.hypot(center.x - preCenter.x, center.z - preCenter.z);
      if (drift > 0.5) {
        log.warn(`[Apartment] ${group.itemPrefix}: post-attach drift ${drift.toFixed(2)}m`);
      }

      // Build ID and label
      const hasDuplicates = instanceCount > 1;
      const baseId = group.itemPrefix.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/_+$/, "");
      const id = hasDuplicates ? `${baseId}_${instanceIdx}` : baseId;

      const autoLabel = hasDuplicates
        ? `${makeLabel(group.itemPrefix)} #${instanceIdx + 1}`
        : makeLabel(group.itemPrefix);
      const label = hasDuplicates
        ? `${getDisplayName(group.itemPrefix, makeLabel(group.itemPrefix))} #${instanceIdx + 1}`
        : getDisplayName(group.itemPrefix, autoLabel);

      const w = Math.max(size.x, 0.05);
      const d = Math.max(size.z, 0.05);
      const h = Math.max(size.y, 0.05);

      // Collect original node names for persistence/catalog
      const nodeNames = available.map((m) => m.name).filter(Boolean);

      items.push({
        id, label,
        shape: classifyShape(group.itemPrefix, w, d),
        color: itemColor(id),
        x: center.x, z: center.z, y: box.min.y,
        width: w, depth: d, height: h,
        rotation: 0,
        visible: true,
        nodeNames,
        wrapperGroup: wrapper,
      });
    }

    log.info(`[Apartment] Extracted ${items.length} furniture items, ${claimedMeshes.size} meshes claimed`);
    for (const item of items) {
      log.info(`  ${item.id}: "${item.label}" [${item.shape}] at (${item.x.toFixed(2)}, ${item.z.toFixed(2)}) size ${item.width.toFixed(2)}×${item.depth.toFixed(2)}×${item.height.toFixed(2)}`);
    }

    useStore.getState().setFurniture(items);

    // ─── Wall cross-section extraction ───
    const wallSegs: WallSegment[] = [];
    let wallIdx = 0;

    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = mesh.name || "";
      if (!name.startsWith("1_") && !name.startsWith("3_")) return;

      const geo = mesh.geometry;
      if (!geo) return;
      const posAttr = geo.getAttribute("position");
      if (!posAttr) return;

      const index = geo.index;
      const triCount = index ? index.count / 3 : posAttr.count / 3;
      const worldMatrix = mesh.matrixWorld;
      const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();

      for (let i = 0; i < triCount; i++) {
        let ia: number, ib: number, ic: number;
        if (index) {
          ia = index.getX(i * 3);
          ib = index.getX(i * 3 + 1);
          ic = index.getX(i * 3 + 2);
        } else {
          ia = i * 3; ib = i * 3 + 1; ic = i * 3 + 2;
        }

        vA.fromBufferAttribute(posAttr, ia).applyMatrix4(worldMatrix);
        vB.fromBufferAttribute(posAttr, ib).applyMatrix4(worldMatrix);
        vC.fromBufferAttribute(posAttr, ic).applyMatrix4(worldMatrix);

        const pts: THREE.Vector3[] = [];
        const edges: [THREE.Vector3, THREE.Vector3][] = [[vA, vB], [vB, vC], [vC, vA]];

        for (const [p1, p2] of edges) {
          const d1 = p1.y - WALL_SLICE_Y;
          const d2 = p2.y - WALL_SLICE_Y;
          if ((d1 > 0) !== (d2 > 0)) {
            const t = d1 / (d1 - d2);
            pts.push(new THREE.Vector3(
              p1.x + t * (p2.x - p1.x), WALL_SLICE_Y,
              p1.z + t * (p2.z - p1.z),
            ));
          } else if (Math.abs(d1) < 0.001) {
            pts.push(p1.clone());
          }
        }

        if (pts.length >= 2) {
          const dx = pts[1].x - pts[0].x;
          const dz = pts[1].z - pts[0].z;
          if (Math.sqrt(dx * dx + dz * dz) > WALL_MIN_SEGMENT_LENGTH) {
            wallSegs.push({
              id: `cs_${wallIdx++}`,
              x1: pts[0].x, z1: pts[0].z,
              x2: pts[1].x, z2: pts[1].z,
              thickness: 0.15,
            });
          }
        }
      }
    });

    log.info(`[Apartment] Extracted ${wallSegs.length} wall segments from cross-section at y=${WALL_SLICE_Y}`);
    useStore.getState().setUserWalls(wallSegs);

    // ─── Door detection: find gaps between wall endpoints ────────────────
    const DOOR_MIN = 0.55;
    const DOOR_MAX = 1.5;
    const endpoints: Array<{ x: number; z: number; segIdx: number; end: "a" | "b" }> = [];
    wallSegs.forEach((seg, i) => {
      endpoints.push({ x: seg.x1, z: seg.z1, segIdx: i, end: "a" });
      endpoints.push({ x: seg.x2, z: seg.z2, segIdx: i, end: "b" });
    });
    const detectedOpenings: import("@/lib/store/types").Opening[] = [];
    for (let i = 0; i < endpoints.length; i++) {
      for (let j = i + 1; j < endpoints.length; j++) {
        if (endpoints[i].segIdx === endpoints[j].segIdx) continue;
        const dx = endpoints[i].x - endpoints[j].x;
        const dz = endpoints[i].z - endpoints[j].z;
        const gap = Math.hypot(dx, dz);
        if (gap >= DOOR_MIN && gap <= DOOR_MAX) {
          // Check no wall segment crosses this gap
          const mx = (endpoints[i].x + endpoints[j].x) / 2;
          const mz = (endpoints[i].z + endpoints[j].z) / 2;
          const blocked = wallSegs.some((w) => {
            const d = Math.abs((w.z2 - w.z1) * mx - (w.x2 - w.x1) * mz + w.x2 * w.z1 - w.z2 * w.x1)
              / Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
            return d < 0.15 && Math.hypot(mx - (w.x1 + w.x2) / 2, mz - (w.z1 + w.z2) / 2)
              < Math.hypot(w.x2 - w.x1, w.z2 - w.z1) / 2 + 0.1;
          });
          if (!blocked) {
            const dup = detectedOpenings.some((o) =>
              Math.hypot((o.x1 + o.x2) / 2 - mx, (o.z1 + o.z2) / 2 - mz) < 0.3);
            if (!dup) {
              detectedOpenings.push({
                id: `door_${detectedOpenings.length}`,
                kind: "door",
                x1: endpoints[i].x, z1: endpoints[i].z,
                x2: endpoints[j].x, z2: endpoints[j].z,
                height: 2.1,
              });
            }
          }
        }
      }
    }
    if (detectedOpenings.length > 0) {
      useStore.getState().setOpenings(detectedOpenings);
      log.info(`[Apartment] Detected ${detectedOpenings.length} door opening(s)`);
    }

    // Notify parent
    onReadyRef.current?.(root);

    // Fix #11/#25: dispose on unmount
    return () => {
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      });
    };
  }, [root]);

  return <primitive object={root} />;
}

// Start downloading GLB before React mounts (from old)
useGLTF.preload("/apartamento.glb");
