import * as THREE from "three";

export interface NormalizationResult {
  scale: number;
  detectedUnit: "mm" | "cm" | "m";
  min: THREE.Vector3;
  max: THREE.Vector3;
}

/** Normalize scene: unit correction + Y floor-snap. No X/Z centering. */
export function normalizeScene(root: THREE.Object3D): NormalizationResult {
  root.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);

  const detectedUnit: "mm" | "cm" | "m" =
    maxDim > 500 ? "mm" : maxDim > 50 ? "cm" : "m";
  const scale = detectedUnit === "mm" ? 0.001 : detectedUnit === "cm" ? 0.01 : 1;

  if (scale !== 1) {
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
  }

  const scaledBox = new THREE.Box3().setFromObject(root);
  // Y floor-snap only — no X/Z centering
  if (Math.abs(scaledBox.min.y) > 0.01) {
    root.position.y -= scaledBox.min.y;
    root.updateMatrixWorld(true);
  }

  const finalBox = new THREE.Box3().setFromObject(root);
  return {
    scale,
    detectedUnit,
    min: finalBox.min.clone(),
    max: finalBox.max.clone(),
  };
}
