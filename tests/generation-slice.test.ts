/**
 * Generation slice + store integration tests.
 * Verifies the store plumbing that useDesignStream relies on.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { useStore } from "@/lib/store";

describe("generation slice", () => {
  beforeEach(() => {
    useStore.getState().resetGeneration();
    useStore.getState().setSceneSource("viewer");
    useStore.getState().setFurniture([]);
  });

  it("starts idle", () => {
    expect(useStore.getState().generationStatus).toBe("idle");
    expect(useStore.getState().variants).toEqual([]);
  });

  it("transitions through pipeline stages", () => {
    const s = useStore.getState();
    s.setGenerationStatus("starting");
    expect(useStore.getState().generationStatus).toBe("starting");
    s.setGenerationStatus("style");
    expect(useStore.getState().generationStatus).toBe("style");
    s.setGenerationStatus("complete");
    expect(useStore.getState().generationStatus).toBe("complete");
  });

  it("reset clears variants + error + status", () => {
    const s = useStore.getState();
    s.setGenerationStatus("error");
    s.setGenerationError("boom");
    s.addVariant({
      id: "v1",
      seed: 111,
      thumbnailColor: "#ccc",
      sceneSnapshot: {},
      score: 5.0,
    });
    s.resetGeneration();
    const after = useStore.getState();
    expect(after.generationStatus).toBe("idle");
    expect(after.generationError).toBeNull();
    expect(after.variants).toEqual([]);
  });

  it("sceneSource controls viewer rendering path", () => {
    const s = useStore.getState();
    expect(useStore.getState().sceneSource).toBe("viewer");
    s.setSceneSource("room-director");
    expect(useStore.getState().sceneSource).toBe("room-director");
  });
});
