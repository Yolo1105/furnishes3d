import * as THREE from "three";
import type { FurnitureItem } from "@/lib/store/types";

export interface CatalogItem {
  id: string;
  label: string;
  category: string;
  shape: string;
  width: number;
  depth: number;
  height: number;
  sourceGlb: string;
  nodeNames: string[];
}

export interface CatalogIndex {
  version: string;
  items: CatalogItem[];
}

export async function loadCatalog(url = "/catalog/index.json"): Promise<CatalogIndex> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Catalog fetch failed: ${res.status}`);
  return res.json();
}

function buildNameIndex(root: THREE.Object3D): Map<string, THREE.Object3D[]> {
  const idx = new Map<string, THREE.Object3D[]>();
  root.traverse((o) => {
    if (!o.name) return;
    let bucket = idx.get(o.name);
    if (!bucket) { bucket = []; idx.set(o.name, bucket); }
    bucket.push(o);
    if (o.name.includes(" ")) {
      const alt = o.name.replace(/ /g, "_");
      if (!idx.has(alt)) idx.set(alt, bucket);
    }
  });
  return idx;
}

export function spawnFromCatalog(
  entry: CatalogItem,
  sourceRoot: THREE.Object3D,
  apartmentRoot: THREE.Object3D,
  position: { x: number; z: number },
): FurnitureItem | null {
  const nameIdx = buildNameIndex(sourceRoot);
  const wrapper = new THREE.Group();
  wrapper.name = `catalog_${entry.id}_${Date.now()}`;

  let meshCount = 0;
  for (const nodeName of entry.nodeNames) {
    const hash = nodeName.lastIndexOf("#");
    let baseName = nodeName;
    let wantIdx = 0;
    if (hash >= 0 && /^\d+$/.test(nodeName.slice(hash + 1))) {
      baseName = nodeName.slice(0, hash);
      wantIdx = parseInt(nodeName.slice(hash + 1), 10);
    }
    let bucket = nameIdx.get(baseName);
    if (!bucket?.length && baseName.includes(" "))
      bucket = nameIdx.get(baseName.replace(/ /g, "_"));
    if (!bucket?.[wantIdx]) continue;
    const cloned = bucket[wantIdx].clone(true);
    const worldPos = new THREE.Vector3();
    bucket[wantIdx].getWorldPosition(worldPos);
    cloned.position.sub(worldPos);
    wrapper.add(cloned);
    meshCount++;
  }
  if (meshCount === 0) return null;

  wrapper.position.set(position.x, 0, position.z);
  apartmentRoot.add(wrapper);

  const newId = `${entry.id}_spawn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: newId,
    label: entry.label,
    shape: entry.shape as any,
    color: "#6B8DD6",
    x: position.x, y: 0, z: position.z,
    width: entry.width, depth: entry.depth, height: entry.height,
    rotation: 0,
    visible: true,
    nodeNames: entry.nodeNames,
    catalogAssetId: entry.id,
    wrapperGroup: wrapper,
  };
}

export function findDropPosition(
  preferred: { x: number; z: number },
  itemWidth: number, itemDepth: number,
  existing: ReadonlyArray<{ x: number; z: number; width: number; depth: number; visible: boolean }>,
): { x: number; z: number } {
  const halfW = itemWidth / 2, halfD = itemDepth / 2, margin = 0.1;
  const collides = (x: number, z: number) => {
    for (const f of existing) {
      if (!f.visible) continue;
      if (Math.abs(x - f.x) < halfW + f.width / 2 + margin &&
          Math.abs(z - f.z) < halfD + f.depth / 2 + margin) return true;
    }
    return false;
  };
  if (!collides(preferred.x, preferred.z)) return preferred;
  for (let r = 0.25; r <= 3; r += 0.25) {
    const pts = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.25));
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const x = preferred.x + Math.cos(a) * r;
      const z = preferred.z + Math.sin(a) * r;
      if (!collides(x, z)) return { x, z };
    }
  }
  return preferred;
}
