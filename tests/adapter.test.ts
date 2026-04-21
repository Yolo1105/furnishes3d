/**
 * Adapter tests — prove AssembledScene ↔ FurnitureItem round-trips correctly.
 *
 * The axis swap between Room Director (z-up, y=depth) and interior-studio
 * (y-up, z=depth) is the highest-risk part of the integration. A test that
 * silently passes doesn't help; these tests check specific numeric values.
 */
import { describe, it, expect } from "vitest";
import {
  snapRotation,
  pieceToFurniture,
  furnitureToPiece,
  assembledSceneToStudio,
  studioToAssembledScene,
} from "@/lib/director/adapter";
import type { AssembledScene, PlacedPiece } from "@/lib/director/schema";

function makeScene(overrides: Partial<AssembledScene> = {}): AssembledScene {
  return {
    style: {
      name: "test",
      palette: { walls: "#ffffff", accent: "#5C4A3A" },
      materials: {},
      mood: "neutral",
      lighting: "neutral",
      forbidden: [],
    },
    room: {
      width_m: 4.0,
      depth_m: 3.0,
      height_m: 2.7,
      shape: "rectangle",
      openings: [],
    },
    pieces: [],
    walls: [],
    openings: [],
    layout_score: null,
    score_breakdown: null,
    ...overrides,
  };
}

function makePiece(overrides: Partial<PlacedPiece> = {}): PlacedPiece {
  return {
    id: "bed_1",
    category: "bed",
    description: "queen bed",
    dimensions: { length: 2.0, width: 1.6, height: 0.5 },
    position: { x: 0, y: 0, z: 0 },
    rotation: { z_angle: 0 },
    is_on_floor: true,
    satisfied_relations: [],
    ...overrides,
  };
}

describe("snapRotation", () => {
  it("snaps 0 degrees", () => {
    expect(snapRotation(0)).toEqual({ snapped: 0, exact: 0 });
  });
  it("snaps 89 to 90", () => {
    expect(snapRotation(89).snapped).toBe(90);
  });
  it("snaps 91 to 90", () => {
    expect(snapRotation(91).snapped).toBe(90);
  });
  it("snaps 270 to 270", () => {
    expect(snapRotation(270).snapped).toBe(270);
  });
  it("normalizes 359 to 0", () => {
    expect(snapRotation(359).snapped).toBe(0);
  });
  it("handles negative degrees", () => {
    expect(snapRotation(-90).snapped).toBe(270);
  });
});

describe("pieceToFurniture axis mapping", () => {
  it("maps RD position.x to studio.x", () => {
    const p = makePiece({ position: { x: 1.5, y: 0, z: 0 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.x).toBe(1.5);
  });

  it("maps RD position.z (up) to studio.y (up)", () => {
    const p = makePiece({ position: { x: 0, y: 0, z: 0.25 } }); // 0.25m off floor
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.y).toBe(0.25);
  });

  it("maps RD position.y (depth) to studio.z (depth)", () => {
    const p = makePiece({ position: { x: 0, y: 2.0, z: 0 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.z).toBe(2.0);
  });

  it("maps RD dimensions.length to studio.width (x-extent)", () => {
    const p = makePiece({ dimensions: { length: 2.0, width: 1.5, height: 0.6 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.width).toBe(2.0);
  });

  it("maps RD dimensions.width to studio.depth (z-extent)", () => {
    const p = makePiece({ dimensions: { length: 2.0, width: 1.5, height: 0.6 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.depth).toBe(1.5);
  });

  it("maps RD dimensions.height to studio.height (vertical)", () => {
    const p = makePiece({ dimensions: { length: 2.0, width: 1.5, height: 0.6 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.height).toBe(0.6);
  });

  it("snaps rotation z_angle to 0/90/180/270", () => {
    const p = makePiece({ rotation: { z_angle: 88 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.rotation).toBe(90);
  });

  it("preserves exact rotation in meta", () => {
    const p = makePiece({ rotation: { z_angle: 88 } });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect((f.meta as { exactRotation: number }).exactRotation).toBe(88);
  });

  it("stamps source=room-director in meta", () => {
    const p = makePiece();
    const f = pieceToFurniture(p, makeScene(), 0);
    expect((f.meta as { source: string }).source).toBe("room-director");
  });

  it("uses rd: prefix for catalogAssetId when glb_url present", () => {
    const p = makePiece({ id: "xyz", glb_url: "https://fal.ai/model.glb" });
    const f = pieceToFurniture(p, makeScene(), 0);
    expect(f.catalogAssetId).toBe("rd:xyz");
  });
});

describe("round-trip fidelity", () => {
  it("piece → furniture → piece preserves dimensions", () => {
    const original = makePiece({
      dimensions: { length: 2.34, width: 1.67, height: 0.89 },
    });
    const furniture = pieceToFurniture(original, makeScene(), 0);
    const back = furnitureToPiece(furniture);
    expect(back.dimensions).toEqual(original.dimensions);
  });

  it("piece → furniture → piece preserves position", () => {
    const original = makePiece({
      position: { x: 1.5, y: 2.3, z: 0.7 },
    });
    const furniture = pieceToFurniture(original, makeScene(), 0);
    const back = furnitureToPiece(furniture);
    expect(back.position).toEqual(original.position);
  });

  it("piece → furniture → piece preserves exact rotation when snapping", () => {
    const original = makePiece({ rotation: { z_angle: 87 } });
    const furniture = pieceToFurniture(original, makeScene(), 0);
    const back = furnitureToPiece(furniture);
    // The snap is 90, but the exact value in meta round-trips back.
    expect(back.rotation.z_angle).toBe(87);
  });

  it("piece → furniture → piece preserves glb_url", () => {
    const original = makePiece({
      glb_url: "https://fal.ai/x.glb",
      preview_glb_url: "https://fal.ai/x_preview.glb",
    });
    const furniture = pieceToFurniture(original, makeScene(), 0);
    const back = furnitureToPiece(furniture);
    expect(back.glb_url).toBe(original.glb_url);
    expect(back.preview_glb_url).toBe(original.preview_glb_url);
  });

  it("piece → furniture → piece preserves satisfied_relations", () => {
    const original = makePiece({
      satisfied_relations: ["on_wall_east", "near_window_1"],
    });
    const furniture = pieceToFurniture(original, makeScene(), 0);
    const back = furnitureToPiece(furniture);
    expect(back.satisfied_relations).toEqual(original.satisfied_relations);
  });
});

describe("assembledSceneToStudio", () => {
  it("converts full scene with multiple pieces", () => {
    const scene = makeScene({
      pieces: [
        makePiece({ id: "bed_1" }),
        makePiece({ id: "nightstand_1", category: "nightstand" }),
      ],
    });
    const studio = assembledSceneToStudio(scene);
    expect(studio.furniture).toHaveLength(2);
    expect(studio.source).toBe("room-director");
    expect(studio.furniture.map((f) => f.id)).toEqual(["bed_1", "nightstand_1"]);
  });

  it("derives RoomMeta from backend RoomShell", () => {
    const scene = makeScene({
      room: {
        width_m: 5.0,
        depth_m: 4.0,
        height_m: 2.7,
        shape: "rectangle",
        openings: [],
      },
    });
    const studio = assembledSceneToStudio(scene);
    expect(studio.roomMeta.width).toBe(5.0);
    expect(studio.roomMeta.depth).toBe(4.0);
    expect(studio.roomMeta.minX).toBe(-2.5);
    expect(studio.roomMeta.maxX).toBe(2.5);
    expect(studio.roomMeta.minZ).toBe(-2.0);
    expect(studio.roomMeta.maxZ).toBe(2.0);
  });

  it("passes through walls and openings", () => {
    const scene = makeScene({
      walls: [
        { id: "w1", x1: -2, z1: 1.5, x2: 2, z2: 1.5, thickness: 0.15 },
      ],
      openings: [
        {
          id: "o1",
          kind: "door",
          wallId: "w1",
          x1: -0.5,
          z1: 1.5,
          x2: 0.4,
          z2: 1.5,
          height: 2.1,
          swing: "left",
        },
      ],
    });
    const studio = assembledSceneToStudio(scene);
    expect(studio.walls).toHaveLength(1);
    expect(studio.walls[0].id).toBe("w1");
    expect(studio.openings).toHaveLength(1);
    expect(studio.openings[0].kind).toBe("door");
  });
});

describe("studioToAssembledScene reverse", () => {
  it("builds a valid AssembledScene from a furniture array", () => {
    const scene = makeScene({
      pieces: [makePiece({ id: "chair_1" })],
    });
    const studio = assembledSceneToStudio(scene);
    const back = studioToAssembledScene({
      furniture: studio.furniture,
      roomMeta: studio.roomMeta,
    });
    expect(back.pieces).toHaveLength(1);
    expect(back.pieces[0].id).toBe("chair_1");
  });

  it("skips hidden furniture", () => {
    const scene = makeScene({
      pieces: [
        makePiece({ id: "visible_1" }),
        makePiece({ id: "hidden_1" }),
      ],
    });
    const studio = assembledSceneToStudio(scene);
    // Mark one as hidden
    studio.furniture[1].isHidden = true;
    const back = studioToAssembledScene({
      furniture: studio.furniture,
      roomMeta: studio.roomMeta,
    });
    expect(back.pieces).toHaveLength(1);
    expect(back.pieces[0].id).toBe("visible_1");
  });
});
