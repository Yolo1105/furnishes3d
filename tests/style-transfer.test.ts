/**
 * Style transfer feature tests.
 * Covers extractStyleBible, previewStyleTransfer, applyStyleTransfer,
 * and the end-to-end transferStyle flow.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock project store
const mockProject = vi.fn();
vi.mock("@/lib/projects/projectStore", () => ({
  loadProject: () => mockProject(),
  listProjects: () => Promise.resolve([]),
}));

// Mock store
const storeState: Record<string, unknown> = {
  furniture: [],
  pushSnapshot: vi.fn(),
  updateFurniture: vi.fn(),
};
vi.mock("@/lib/store", () => ({
  useStore: {
    getState: () => storeState,
  },
}));

// Mock three materials override
vi.mock("@/lib/three/materialOverride", () => ({
  applyMaterialOverride: vi.fn(),
}));

import {
  extractStyleBible,
  previewStyleTransfer,
  applyStyleTransfer,
  transferStyle,
} from "@/lib/style-transfer/client";

describe("style-transfer/client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeState.furniture = [];
    global.fetch = vi.fn();
  });

  // ─── extractStyleBible ──────────────────────────────────────────

  describe("extractStyleBible", () => {
    it("returns bad_source when project not found", async () => {
      mockProject.mockResolvedValue(null);
      const r = await extractStyleBible("missing");
      expect(r).toHaveProperty("kind", "bad_source");
    });

    it("returns bad_source when project is not generated", async () => {
      mockProject.mockResolvedValue({
        id: "p1",
        sceneSource: "viewer",
        name: "not generated",
      });
      const r = await extractStyleBible("p1");
      expect(r).toHaveProperty("kind", "bad_source");
    });

    it("returns inline StyleBible when originalScene has it baked in", async () => {
      const bakedBible = {
        name: "warm minimalist",
        palette: { walls: "#ffffff", accent: "#000000" },
        materials: {},
        lighting: "warm-soft",
        mood: "calm",
        forbidden: [],
      };
      mockProject.mockResolvedValue({
        id: "p1",
        sceneSource: "room-director",
        name: "warm minimalist living room",
        originalScene: { styleBible: bakedBible },
      });
      const r = await extractStyleBible("p1");
      expect(r).toEqual(bakedBible);
    });

    it("calls /api/director/style-anchor when no baked style", async () => {
      mockProject.mockResolvedValue({
        id: "p1",
        sceneSource: "room-director",
        name: "moody library",
      });
      global.fetch = vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              name: "moody library",
              palette: { walls: "#2a2a2a", accent: "#c4915a" },
              materials: {},
              lighting: "moody",
              mood: "rich",
              forbidden: [],
            }),
        } as Response)
      ) as unknown as typeof fetch;
      const r = await extractStyleBible("p1");
      expect("palette" in r).toBe(true);
      if ("palette" in r) {
        expect(r.name).toBe("moody library");
      }
    });

    it("returns unavailable on 503 from backend", async () => {
      mockProject.mockResolvedValue({
        id: "p1",
        sceneSource: "room-director",
        name: "x",
      });
      global.fetch = vi.fn(() =>
        Promise.resolve({ ok: false, status: 503 } as Response)
      ) as unknown as typeof fetch;
      const r = await extractStyleBible("p1");
      expect(r).toHaveProperty("kind", "unavailable");
    });
  });

  // ─── previewStyleTransfer ──────────────────────────────────────

  describe("previewStyleTransfer", () => {
    it("calls /api/director/color-correct with target palette", async () => {
      storeState.furniture = [
        {
          id: "a",
          color: "#888888",
          label: "sofa",
          width: 2,
          depth: 1,
          height: 1,
          x: 0,
          y: 0,
          z: 0,
          rotation: 0,
          visible: true,
          shape: "box",
          nodeNames: [],
        },
      ];
      global.fetch = vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              tints: [{ piece_id: "a", tint_rgb: [200, 150, 100] }],
            }),
        } as Response)
      ) as unknown as typeof fetch;
      const r = await previewStyleTransfer({
        name: "test",
        palette: { walls: "#ffffff", accent: "#c4915a" },
        materials: {},
        lighting: "neutral",
        mood: "calm",
        forbidden: [],
      });
      expect("tints" in r).toBe(true);
      if ("tints" in r) {
        expect(r.tints).toHaveLength(1);
      }
    });

    it("returns error on malformed response", async () => {
      global.fetch = vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ bad: "shape" }),
        } as Response)
      ) as unknown as typeof fetch;
      const r = await previewStyleTransfer({
        name: "x",
        palette: { walls: "#fff", accent: "#000" },
        materials: {},
        lighting: "neutral",
        mood: "",
        forbidden: [],
      });
      expect(r).toHaveProperty("kind", "bad_response");
    });
  });

  // ─── applyStyleTransfer ────────────────────────────────────────

  describe("applyStyleTransfer", () => {
    it("pushes a snapshot and updates matching pieces only", () => {
      storeState.furniture = [
        { id: "a", color: "#888888" },
        { id: "b", color: "#aaaaaa" },
      ];
      const tints = [
        { piece_id: "a", tint_rgb: [100, 200, 50] as [number, number, number] },
        { piece_id: "missing", tint_rgb: [0, 0, 0] as [number, number, number] },
      ];
      const count = applyStyleTransfer(tints);
      expect(count).toBe(1);
      expect(storeState.pushSnapshot).toHaveBeenCalledTimes(1);
      expect(storeState.updateFurniture).toHaveBeenCalledWith("a", {
        color: expect.stringMatching(/^#[0-9a-f]{6}$/i),
      });
    });

    it("returns 0 when no tints match any piece", () => {
      storeState.furniture = [{ id: "x", color: "#fff" }];
      const count = applyStyleTransfer([
        { piece_id: "not-there", tint_rgb: [1, 2, 3] as [number, number, number] },
      ]);
      expect(count).toBe(0);
    });
  });

  // ─── transferStyle (integration) ───────────────────────────────

  describe("transferStyle end-to-end", () => {
    it("propagates errors from extraction stage", async () => {
      mockProject.mockResolvedValue(null);
      const r = await transferStyle("missing");
      expect(r).toHaveProperty("kind", "bad_source");
    });
  });
});
