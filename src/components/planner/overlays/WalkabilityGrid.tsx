"use client";

// Renders a translucent green tile over each free cell of the occupancy
// grid. Gives the user a visual read on which floor area is actually
// walkable given current furniture + walls + openings.
//
// Uses instancedMesh so hundreds of cells render as a single draw call.

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";
import { buildOccupancyGrid } from "@/lib/tour/pathfinding";
import { boundsFromRoomMeta } from "@/lib/collision";

const CELL_HEIGHT = 0.01;

export function WalkabilityGrid() {
  const furniture = useStore((s) => s.furniture);
  const walls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);
  const roomMeta = useStore((s) => s.roomMeta);

  const { freeCells, cellSize } = useMemo(() => {
    const bounds = boundsFromRoomMeta(roomMeta);
    if (!bounds) return { freeCells: [] as Array<[number, number]>, cellSize: 0 };
    const grid = buildOccupancyGrid(furniture, bounds, walls, openings);
    const { cols, rows, blocked, cellSize } = grid;
    const cells: Array<[number, number]> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!blocked[r * cols + c]) {
          const x = bounds.minX + (c + 0.5) * cellSize - cellSize;
          const z = bounds.minZ + (r + 0.5) * cellSize - cellSize;
          cells.push([x, z]);
        }
      }
    }
    return { freeCells: cells, cellSize };
  }, [furniture, walls, openings, roomMeta]);

  const meshRef = useRef<THREE.InstancedMesh>(null);
  const count = freeCells.length;

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < freeCells.length; i++) {
      const [x, z] = freeCells[i];
      dummy.position.set(x, CELL_HEIGHT, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [freeCells]);

  if (count === 0 || cellSize === 0) return null;

  // Tile is slightly smaller than cell so grid lines are visible.
  const tile = cellSize * 0.9;

  return (
    <instancedMesh
      ref={meshRef}
      args={[undefined, undefined, count]}
      renderOrder={-1}
    >
      <planeGeometry args={[tile, tile]} />
      <meshBasicMaterial
        color={0x22aa44}
        transparent
        opacity={0.22}
        depthWrite={false}
      />
    </instancedMesh>
  );
}
