/**
 * HealthPanel smoke test — verifies the panel computes a green status
 * when the scene has no issues, and surfaces an issue when pieces overlap.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { HealthPanel } from "@/components/viewer/HealthPanel";
import { useStore } from "@/lib/store";
import type { FurnitureItem } from "@/lib/store/types";

function mkItem(id: string, x: number, z: number, extra: Partial<FurnitureItem> = {}): FurnitureItem {
  return {
    id,
    label: `Item ${id}`,
    shape: "box",
    color: "#ccc",
    x,
    y: 0,
    z,
    width: 1,
    depth: 1,
    height: 1,
    rotation: 0,
    visible: true,
    nodeNames: [],
    ...extra,
  };
}

describe("HealthPanel", () => {
  beforeEach(() => {
    useStore.setState({
      furniture: [],
      openings: [],
      userWalls: [],
      roomMeta: {
        width: 4, depth: 4, height: 2.7,
        minX: -2, maxX: 2, minZ: -2, maxZ: 2, minY: 0, maxY: 2.7,
      },
    });
  });

  it("renders green status with no furniture", () => {
    const { container } = render(<HealthPanel />);
    // "Health · All checks pass" appears as chip text
    expect(container.textContent).toContain("All checks pass");
  });

  it("surfaces overlap issues", () => {
    // Two items at the same position
    useStore.setState({
      furniture: [mkItem("a", 0, 0), mkItem("b", 0, 0)],
    });
    const { container } = render(<HealthPanel />);
    // Panel shows "1 blocked" in its header when severity is blocked
    expect(container.textContent?.toLowerCase()).toContain("blocked");
  });

  it("renders chips row", () => {
    const { container } = render(<HealthPanel />);
    // "No overlaps" chip is always shown
    expect(container.textContent).toContain("No overlaps");
  });
});
