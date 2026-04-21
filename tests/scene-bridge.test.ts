/**
 * Scene bridge tests — round-trip scenes between main store and director store.
 *
 * The bridge is the heart of Phase 2. If round-trips lose data, the whole
 * two-store architecture is broken.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "@/lib/store";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { openInStudio, saveBackToViewer } from "@/lib/bridge/sceneBridge";
import type { FurnitureItem } from "@/lib/store/types";

function makeFurniture(id: string, x: number, z: number): FurnitureItem {
  return {
    id,
    label: `Item ${id}`,
    shape: "box",
    color: "#C4915A",
    x,
    y: 0,
    z,
    width: 1,
    depth: 1,
    height: 1,
    rotation: 0,
    visible: true,
    nodeNames: [],
  };
}

describe("scene bridge", () => {
  beforeEach(() => {
    useStore.setState({
      furniture: [],
      openings: [],
      userWalls: [],
      roomMeta: {
        width: 4, depth: 4, height: 2.7,
        minX: -2, maxX: 2, minZ: -2, maxZ: 2, minY: 0, maxY: 2.7,
      },
      sceneSource: "viewer",
    });
    useDirectorSceneStore.getState().reset();
  });

  describe("openInStudio (main → director)", () => {
    it("returns false when main store is empty and has no roomMeta", () => {
      useStore.setState({ furniture: [], roomMeta: null });
      expect(openInStudio()).toBe(false);
    });

    it("transfers furniture to director store", () => {
      useStore.setState({
        furniture: [makeFurniture("a", 1, 0), makeFurniture("b", -1, 0)],
      });
      expect(openInStudio()).toBe(true);

      const ds = useDirectorSceneStore.getState();
      expect(ds.scene).not.toBeNull();
      expect(ds.scene!.pieces).toHaveLength(2);
      expect(ds.pieces.size).toBe(2);
      expect(ds.pieces.has("a")).toBe(true);
    });

    it("transfers room dimensions correctly", () => {
      useStore.setState({
        furniture: [makeFurniture("x", 0, 0)],
        roomMeta: {
          width: 6, depth: 5, height: 2.7,
          minX: -3, maxX: 3, minZ: -2.5, maxZ: 2.5, minY: 0, maxY: 2.7,
        },
      });
      openInStudio();
      const scene = useDirectorSceneStore.getState().scene!;
      expect(scene.room.width_m).toBe(6);
      expect(scene.room.depth_m).toBe(5);
    });
  });

  describe("saveBackToViewer (director → main)", () => {
    it("returns false when director store is empty", () => {
      expect(saveBackToViewer()).toBe(false);
    });

    it("sets sceneSource to room-director after transfer", () => {
      // Seed director store with a scene via openInStudio first
      useStore.setState({ furniture: [makeFurniture("seed", 0, 0)] });
      openInStudio();

      // Reset main store to prove the bridge actually carries data back
      useStore.setState({
        furniture: [],
        sceneSource: "viewer",
      });

      expect(saveBackToViewer()).toBe(true);
      expect(useStore.getState().sceneSource).toBe("room-director");
      expect(useStore.getState().furniture).toHaveLength(1);
    });
  });

  describe("round-trip fidelity", () => {
    it("main → director → main preserves piece count and positions", () => {
      const originals = [
        makeFurniture("a", 1.5, 0.3),
        makeFurniture("b", -1.2, -0.8),
        makeFurniture("c", 0.1, 1.9),
      ];
      useStore.setState({ furniture: originals });

      openInStudio();

      // Clear main store to prove round-trip pulls data from director
      useStore.setState({ furniture: [], sceneSource: "viewer" });

      saveBackToViewer();
      const after = useStore.getState().furniture;

      expect(after).toHaveLength(3);
      // Positions survived axis swap round-trip (studio → rd → studio)
      for (const orig of originals) {
        const round = after.find((f) => f.id === orig.id)!;
        expect(round).toBeDefined();
        expect(round.x).toBeCloseTo(orig.x, 5);
        expect(round.z).toBeCloseTo(orig.z, 5);
      }
    });
  });
});
