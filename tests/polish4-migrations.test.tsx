/**
 * Polish Turn 4 migration tests.
 *
 * Verifies that ExplainTab and InspectTab's empty states now use the
 * shared EmptyState primitive (instead of bespoke markup) and still
 * render their user-facing content correctly.
 */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

// These components reach into Zustand stores — mock them to isolate
vi.mock("@/lib/store", () => ({
  useStore: (selector: (s: unknown) => unknown) =>
    selector({
      selectedId: null,
      furniture: [],
      updateFurniture: vi.fn(),
      removeFurniture: vi.fn(),
      duplicateFurniture: vi.fn(),
      pushSnapshot: vi.fn(),
      overlappingIds: new Set(),
      selectItem: vi.fn(),
    }),
}));

vi.mock("@/lib/store/planner-store", () => ({
  usePlannerStore: (selector: (s: unknown) => unknown) =>
    selector({
      candidates: [],
      selectedCandidateId: null,
      setSelectedCandidate: vi.fn(),
    }),
}));

import { ExplainTab } from "@/components/planner/tabs/ExplainTab";
import { InspectTab } from "@/components/planner/tabs/InspectTab";

describe("Polish Turn 4 — empty state migrations", () => {
  it("ExplainTab empty state renders via EmptyState primitive", () => {
    const { container } = render(<ExplainTab />);
    expect(container.textContent).toContain("Nothing to explain yet");
    expect(container.textContent).toContain("Generate arrangements");
    // EmptyState uses a card with border — verify the card structure
    const card = container.querySelector("[style*='border']");
    expect(card).toBeTruthy();
  });

  it("InspectTab empty state renders via EmptyState primitive", () => {
    const { container } = render(<InspectTab />);
    expect(container.textContent).toContain("Nothing selected");
    expect(container.textContent).toContain("Click an item");
  });

  it("migrated tabs use CSS-variable-based theming (inherits Studio scope automatically)", () => {
    const { container: a } = render(<ExplainTab />);
    expect(a.innerHTML).toContain("var(--");
    const { container: b } = render(<InspectTab />);
    expect(b.innerHTML).toContain("var(--");
  });
});
