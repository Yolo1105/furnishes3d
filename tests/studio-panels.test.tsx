/**
 * Studio panels smoke tests — each panel renders in isolation without
 * crashing. This is NOT a deep-functionality test; it verifies the panel
 * mounts with minimal/empty props. Phase 2 goal: prove that after Turn 9's
 * import rewrites, all 8 panels can actually be instantiated.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

// Mock next/navigation for panels that import it transitively
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/studio",
}));

import { RefineChat } from "@/components/studio/shared/RefineChat";
import { WhatIfPanel } from "@/components/studio/shared/WhatIfPanel";
import { TransitionPanel } from "@/components/studio/shared/TransitionPanel";
import { ColorDriftPanel } from "@/components/studio/shared/ColorDriftPanel";
import { ExplainPanel } from "@/components/studio/shared/ExplainPanel";
import { LineageDrawer } from "@/components/studio/shared/LineageDrawer";
import { SavedRoomsList } from "@/components/studio/shared/SavedRoomsList";
import { BenchmarkPicker } from "@/components/studio/shared/BenchmarkPicker";

import type { AssembledScene } from "@/lib/director/rd-native-schema";

function minimalScene(): AssembledScene {
  return {
    style: {
      name: "test",
      palette: { walls: "#ffffff", accent: "#000000" },
      materials: {},
      lighting: "neutral",
      mood: "calm",
      forbidden: [],
    },
    room: {
      width_m: 4, depth_m: 3, height_m: 2.7, shape: "rectangle", openings: [],
    },
    pieces: [],
  } as AssembledScene;
}

describe("Studio panels — isolation smoke tests", () => {
  beforeEach(() => {
    // Stub fetch so panels that auto-fetch don't make real network calls
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 503,
        json: () => Promise.resolve({ error: "stub" }),
      } as Response)
    );
  });

  it("RefineChat mounts", () => {
    const { container } = render(<RefineChat />);
    expect(container.textContent).toBeDefined();
  });

  it("WhatIfPanel mounts with minimal scene", () => {
    const { container } = render(<WhatIfPanel scene={minimalScene()} />);
    expect(container.textContent).toBeDefined();
  });

  it("TransitionPanel mounts with minimal scene", () => {
    const { container } = render(<TransitionPanel scene={minimalScene()} />);
    expect(container.textContent).toBeDefined();
  });

  it("ColorDriftPanel mounts with empty colors", () => {
    const { container } = render(
      <ColorDriftPanel sampledColors={[]} palette={{}} />
    );
    expect(container.textContent).toBeDefined();
  });

  it("ExplainPanel mounts with minimal scene", () => {
    const { container } = render(<ExplainPanel scene={minimalScene()} />);
    expect(container.textContent).toBeDefined();
  });

  it("LineageDrawer mounts with empty history", () => {
    const { container } = render(
      <LineageDrawer items={[]} selectedId={null} onSelect={() => {}} />
    );
    expect(container.textContent).toBeDefined();
  });

  it("SavedRoomsList mounts", () => {
    const { container } = render(<SavedRoomsList onResume={() => {}} />);
    expect(container.textContent).toBeDefined();
  });

  it("BenchmarkPicker mounts", () => {
    const { container } = render(<BenchmarkPicker onLoadBenchmark={() => {}} />);
    expect(container.textContent).toBeDefined();
  });
});
