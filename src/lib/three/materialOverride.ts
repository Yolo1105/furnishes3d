import * as THREE from "three";
import { getMaterialTexture } from "@/lib/textures";
import type { MaterialFamily } from "@/lib/catalog/materials";

const ORIGINAL_KEY = "__originalMaterial";
const OVERRIDE_KEY = "__overrideMaterial";

interface MeshWithBackup extends THREE.Mesh {
  [ORIGINAL_KEY]?: THREE.Material | THREE.Material[];
  [OVERRIDE_KEY]?: THREE.MeshStandardMaterial;
}

/** Replace every mesh material in `wrapper` with a shared override.
 *  Fix #26: disposes the previous override before creating a new one. */
export function applyMaterialOverride(
  wrapper: THREE.Object3D,
  family: MaterialFamily,
  hex: string,
): void {
  // Dispose previous override first
  wrapper.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const m = obj as MeshWithBackup;
    if (m[OVERRIDE_KEY]) {
      m[OVERRIDE_KEY]!.dispose();
      delete m[OVERRIDE_KEY];
    }
  });

  const tex = getMaterialTexture(family, hex);
  const override = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xffffff,
    metalness: family === "metal" ? 0.7 : 0.05,
    roughness: family === "metal" ? 0.4 : family === "marble" ? 0.25 : 0.85,
  });

  wrapper.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const m = obj as MeshWithBackup;
    if (m[ORIGINAL_KEY] === undefined) m[ORIGINAL_KEY] = m.material;
    m.material = override;
    m[OVERRIDE_KEY] = override;
  });
}

/** Restore each mesh's original material. */
export function clearMaterialOverride(wrapper: THREE.Object3D): void {
  wrapper.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const m = obj as MeshWithBackup;
    if (m[OVERRIDE_KEY]) {
      m[OVERRIDE_KEY]!.dispose();
      delete m[OVERRIDE_KEY];
    }
    if (m[ORIGINAL_KEY] !== undefined) {
      m.material = m[ORIGINAL_KEY] as THREE.Material | THREE.Material[];
      delete m[ORIGINAL_KEY];
    }
  });
}
