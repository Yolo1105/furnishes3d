/**
 * PlacedPiece — renders a single furniture item.
 *
 * Three visual states:
 *   1. PENDING (no GLB yet):     shows a placeholder box with category label
 *   2. PREVIEW (TripoSR GLB):    shows the rough mesh, tagged as "preview"
 *   3. HERO (Hunyuan3D GLB):     shows the final mesh
 *
 * When a hero GLB arrives while preview is showing, we swap silently —
 * this is the UX win of the dual-provider strategy.
 *
 * Interaction:
 *   - Click to select
 *   - Hover to highlight
 *   - Selected piece shows an outline (via drei's <Outlines>)
 *
 * Drag controls live in a separate component (DragController) that
 * attaches to the currently-selected piece only. Keeping selection
 * separate from drag keeps the render cheap.
 *
 * Physics note: we render at the piece's stored center-of-AABB position.
 * The stored dimensions assume the generated GLB is normalized, but GLBs
 * from fal.ai come at arbitrary scale. On GLB load we compute the mesh's
 * bounding box and scale uniformly to match declared dimensions.
 */

"use client";

import { Clone, Outlines, useGLTF } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { GLTF } from "three-stdlib";
import type { PlacedPiece } from "@/lib/director/rd-native-schema";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { DragController } from "./DragController";

type Props = {
  piece: PlacedPiece;
};

export function PlacedPieceMesh({ piece }: Props) {
  const selectedPieceId = useDirectorSceneStore((s) => s.selectedPieceId);
  const hoveredPieceId = useDirectorSceneStore((s) => s.hoveredPieceId);
  const selectPiece = useDirectorSceneStore((s) => s.selectPiece);
  const hoverPiece = useDirectorSceneStore((s) => s.hoverPiece);
  const room = useDirectorSceneStore((s) => s.scene?.room);
  const reportSampledColor = useDirectorSceneStore((s) => s.reportSampledColor);

  const isSelected = selectedPieceId === piece.id;
  const isHovered = hoveredPieceId === piece.id;

  // Prefer hero, fall back to preview. The useGLTF in the child component
  // handles the actual loading / caching.
  const glbUrl = piece.glb_url ?? piece.preview_glb_url ?? null;

  // Convert degrees to radians for Three.js
  const rotationRad = (piece.rotation.z_angle * Math.PI) / 180;

  return (
    <group
      position={[piece.position.x, piece.position.y, piece.position.z]}
      rotation={[0, 0, rotationRad]}
      onPointerOver={(e) => {
        e.stopPropagation();
        hoverPiece(piece.id);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        if (hoveredPieceId === piece.id) hoverPiece(null);
        document.body.style.cursor = "auto";
      }}
      onClick={(e) => {
        e.stopPropagation();
        selectPiece(isSelected ? null : piece.id);
      }}
    >
      {glbUrl ? (
        <GLBModel
          url={glbUrl}
          dimensions={piece.dimensions}
          isPreview={!piece.glb_url && !!piece.preview_glb_url}
          isSelected={isSelected}
          isHovered={isHovered}
          scaleCorrection={piece.scale_correction ?? null}
          colorTint={piece.color_tint ?? null}
          onSampledColor={(hex) => reportSampledColor(piece.id, hex)}
        />
      ) : (
        <PlaceholderBox
          piece={piece}
          isSelected={isSelected}
          isHovered={isHovered}
        />
      )}

      {/* Drag handle — only mounted for the selected piece */}
      {isSelected && room && <DragController piece={piece} room={room} />}
    </group>
  );
}

// ----------------------------------------------------------------------
// GLB model
// ----------------------------------------------------------------------

function GLBModel({
  url,
  dimensions,
  isPreview,
  isSelected,
  isHovered,
  scaleCorrection,
  colorTint,
  onSampledColor,
}: {
  url: string;
  dimensions: PlacedPiece["dimensions"];
  isPreview: boolean;
  isSelected: boolean;
  isHovered: boolean;
  scaleCorrection?: number | null;
  colorTint?: [number, number, number] | null;
  onSampledColor?: (hex: string) => void;
}) {
  const gltf = useGLTF(url) as unknown as GLTF;
  const groupRef = useRef<THREE.Group>(null);

  // Normalize the GLB scale to match declared dimensions.
  // fal.ai returns GLBs at arbitrary scales — we MUST normalize or
  // the scene looks completely wrong (building-sized chairs).
  const scale = useMemo(() => {
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = new THREE.Vector3();
    box.getSize(size);

    // In GLB space, y is up. In our scene, z is up. The GLB's bounding
    // box dimensions map like: GLB x -> our length, GLB z -> our width,
    // GLB y -> our height.
    // We take the max ratio and apply uniformly to preserve proportions.
    const scaleLength = dimensions.length / Math.max(size.x, 0.01);
    const scaleHeight = dimensions.height / Math.max(size.y, 0.01);
    const scaleWidth = dimensions.width / Math.max(size.z, 0.01);
    const base = Math.min(scaleLength, scaleHeight, scaleWidth);

    // Apply post-generation scale correction from /design/scale/check.
    // 1.0 = no correction. Clamp to [0.1, 10] to prevent pathological values.
    const correction =
      typeof scaleCorrection === "number" && scaleCorrection > 0
        ? Math.max(0.1, Math.min(10, scaleCorrection))
        : 1.0;
    return base * correction;
  }, [gltf, dimensions, scaleCorrection]);

  // Center the model on its bounding box center, then offset so its
  // base sits at z=0.
  const offset = useMemo(() => {
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const center = new THREE.Vector3();
    box.getCenter(center);
    return {
      x: -center.x * scale,
      y: -box.min.y * scale, // lift so bottom sits on floor
      z: -center.z * scale,
    };
  }, [gltf, scale]);

  // Apply color_tint by traversing the scene and multiplying each mesh's
  // material.color by the tint RGB. We snapshot each material's original
  // color before modifying so repeated tint applications don't compound
  // (e.g., if the user moves the strength slider back and forth).
  useEffect(() => {
    if (!gltf.scene) return;

    type TintableMaterial = THREE.Material & {
      color?: THREE.Color;
      userData: Record<string, unknown>;
    };

    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats: THREE.Material[] = Array.isArray(obj.material)
        ? obj.material
        : obj.material
          ? [obj.material]
          : [];
      for (const mat of mats) {
        const m = mat as TintableMaterial;
        if (!m.color) continue;
        // Stash original color once so subsequent re-tints are idempotent
        if (!m.userData.__originalColor) {
          m.userData.__originalColor = m.color.clone();
        }
        const original = m.userData.__originalColor as THREE.Color;
        if (colorTint && colorTint.length === 3) {
          const [r, g, b] = colorTint;
          m.color.setRGB(
            Math.max(0, Math.min(1, original.r * r)),
            Math.max(0, Math.min(1, original.g * g)),
            Math.max(0, Math.min(1, original.b * b))
          );
        } else {
          // No tint — revert to original
          m.color.copy(original);
        }
        m.needsUpdate = true;
      }
    });
  }, [gltf.scene, colorTint]);

  // Sample the dominant mesh color for color-drift analysis. We use an
  // area-weighted average across all materials in the GLB, preferring
  // the ORIGINAL stashed colors (i.e. before any tint) so the drift
  // panel reports drift from the generator's output, not from our
  // previously-applied nudges.
  useEffect(() => {
    if (!gltf.scene || !onSampledColor) return;

    type ColoredMat = THREE.Material & {
      color?: THREE.Color;
      userData: Record<string, unknown>;
    };

    let sumR = 0,
      sumG = 0,
      sumB = 0,
      weight = 0;

    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (!obj.geometry) return;

      // Use bounding-box volume as a proxy for "how much does this mesh
      // contribute to the overall look." Big sofa > small screw.
      obj.geometry.computeBoundingBox();
      const bbox = obj.geometry.boundingBox;
      if (!bbox) return;
      const sz = new THREE.Vector3();
      bbox.getSize(sz);
      const w = Math.max(0.001, sz.x * sz.y * sz.z);

      const mats: THREE.Material[] = Array.isArray(obj.material)
        ? obj.material
        : obj.material
          ? [obj.material]
          : [];
      for (const mat of mats) {
        const m = mat as ColoredMat;
        // Prefer the stashed pre-tint color (set by the tint effect above).
        // On first frame this might not exist yet; fall back to current.
        const c =
          (m.userData.__originalColor as THREE.Color | undefined) ?? m.color;
        if (!c) continue;
        sumR += c.r * w;
        sumG += c.g * w;
        sumB += c.b * w;
        weight += w;
      }
    });

    if (weight > 0) {
      const r = Math.round((sumR / weight) * 255);
      const g = Math.round((sumG / weight) * 255);
      const b = Math.round((sumB / weight) * 255);
      const hex =
        "#" +
        [r, g, b]
          .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
          .join("");
      onSampledColor(hex);
    }
  }, [gltf.scene, onSampledColor]);

  const outlineColor = isSelected ? "#f24a12" : "#d46438"; // studio accent / primary
  const outlineThickness = isSelected ? 2.5 : 1.5;

  return (
    <group ref={groupRef}>
      {/* Three.js: Y up. Our scene: Z up. Rotate model from GLB space into
          our world space so pieces stand upright. */}
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <group scale={scale} position={[offset.x, offset.y, offset.z]}>
          <Clone object={gltf.scene} castShadow receiveShadow />
          {(isSelected || isHovered) && (
            <Outlines
              thickness={outlineThickness}
              color={outlineColor}
              transparent
              opacity={isSelected ? 1 : 0.6}
            />
          )}
        </group>
      </group>

      {/* "Preview" badge via a small ring under preview-quality pieces */}
      {isPreview && (
        <mesh position={[0, 0, 0.01]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[
            Math.max(dimensions.length, dimensions.width) * 0.5,
            Math.max(dimensions.length, dimensions.width) * 0.55,
            32,
          ]} />
          <meshBasicMaterial color="#d46438" transparent opacity={0.35} />
        </mesh>
      )}
    </group>
  );
}

// ----------------------------------------------------------------------
// Placeholder for pending pieces
// ----------------------------------------------------------------------

function PlaceholderBox({
  piece,
  isSelected,
  isHovered,
}: {
  piece: PlacedPiece;
  isSelected: boolean;
  isHovered: boolean;
}) {
  const color =
    piece.generation_status === "failed"
      ? "#cc4444"
      : isSelected
      ? "#d46438"
      : isHovered
      ? "#e8875c"
      : "#a89988";

  return (
    <mesh
      position={[0, 0, piece.dimensions.height / 2]}
      castShadow
      receiveShadow
    >
      <boxGeometry
        args={[piece.dimensions.length, piece.dimensions.width, piece.dimensions.height]}
      />
      <meshStandardMaterial
        color={color}
        opacity={0.4}
        transparent
        roughness={0.8}
      />
    </mesh>
  );
}
