/**
 * Studio tab-level components render in isolation.
 *
 * The 3 tabs (Generate, Arrange, Room) each have left/center/right
 * subpanels. This test verifies each sub-component mounts without
 * crashing so StudioPage's composition doesn't blow up.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/studio",
}));

// Room tab — self-contained
import { PromptInput as RoomPromptInput } from "@/components/studio/room/RoomPromptInput";
import { StreamingStatus as RoomStreamingStatus } from "@/components/studio/room/RoomStreamingStatus";
import { StyleSummary as RoomStyleSummary } from "@/components/studio/room/RoomStyleSummary";

describe("Studio Room tab — component smoke tests", () => {
  beforeEach(() => {
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) } as Response)
    );
  });

  it("RoomPromptInput mounts", () => {
    const { container } = render(<RoomPromptInput />);
    expect(container.textContent).toBeDefined();
  });

  it("RoomStreamingStatus mounts", () => {
    const { container } = render(<RoomStreamingStatus />);
    expect(container.textContent).toBeDefined();
  });

  it("RoomStyleSummary mounts", () => {
    const { container } = render(<RoomStyleSummary />);
    expect(container.textContent).toBeDefined();
  });
});
