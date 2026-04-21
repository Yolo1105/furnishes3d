/**
 * UX Turn 1 tests — save state, studio auto-bridge, welcome card.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";

// ──────────────────────────────────────────────────────────
// Save state pub/sub
// ──────────────────────────────────────────────────────────

describe("saveState pub/sub", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("starts in idle state", async () => {
    const { getSaveState } = await import("@/lib/projects/saveState");
    const current = getSaveState();
    expect(current.state).toBe("idle");
  });

  it("setSaveState transitions and notifies subscribers", async () => {
    const { setSaveState, subscribeSaveState } = await import(
      "@/lib/projects/saveState"
    );
    const received: string[] = [];
    const unsub = subscribeSaveState((s) => received.push(s));
    setSaveState("dirty");
    setSaveState("saving");
    setSaveState("saved");
    unsub();
    // Priming call + 3 transitions
    expect(received).toEqual(["idle", "dirty", "saving", "saved"]);
  });

  it("setSaveState('saved') records a timestamp", async () => {
    const { setSaveState, getSaveState } = await import(
      "@/lib/projects/saveState"
    );
    setSaveState("saving");
    setSaveState("saved");
    const c = getSaveState();
    expect(c.state).toBe("saved");
    expect(typeof c.savedAt).toBe("number");
    expect(c.savedAt).toBeGreaterThan(0);
  });

  it("subscribers receiving errors don't break other subscribers", async () => {
    const { setSaveState, subscribeSaveState } = await import(
      "@/lib/projects/saveState"
    );
    const good: string[] = [];
    const u1 = subscribeSaveState(() => {
      throw new Error("bad listener");
    });
    const u2 = subscribeSaveState((s) => good.push(s));
    setSaveState("dirty");
    expect(good).toContain("dirty");
    u1();
    u2();
  });

  it("unsubscribe stops receiving updates", async () => {
    const { setSaveState, subscribeSaveState } = await import(
      "@/lib/projects/saveState"
    );
    const received: string[] = [];
    const unsub = subscribeSaveState((s) => received.push(s));
    unsub();
    const before = received.length;
    setSaveState("dirty");
    expect(received.length).toBe(before);
  });
});

// ──────────────────────────────────────────────────────────
// SaveStateIndicator component
// ──────────────────────────────────────────────────────────

const mockStoreState: Record<string, unknown> = { currentProjectId: null };
vi.mock("@/lib/store", () => ({
  useStore: (selector: (s: unknown) => unknown) => selector(mockStoreState),
}));

describe("SaveStateIndicator", () => {
  beforeEach(() => {
    mockStoreState.currentProjectId = null;
  });

  it("renders nothing when no project is loaded", async () => {
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const { container } = render(<SaveStateIndicator />);
    expect(container.textContent).toBe("");
  });

  it("renders save state when a project is loaded", async () => {
    mockStoreState.currentProjectId = "p1";
    const { setSaveState } = await import("@/lib/projects/saveState");
    setSaveState("dirty");
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const { container } = render(<SaveStateIndicator />);
    await waitFor(() => {
      expect(container.textContent).toContain("Unsaved");
    });
  });

  it("updates display when save state changes", async () => {
    mockStoreState.currentProjectId = "p1";
    const { setSaveState } = await import("@/lib/projects/saveState");
    setSaveState("idle");
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const { container } = render(<SaveStateIndicator />);
    // Empty initially (idle)
    expect(container.textContent).toBe("");
    setSaveState("saving");
    await waitFor(() => {
      expect(container.textContent).toContain("Saving");
    });
  });
});

// ──────────────────────────────────────────────────────────
// ViewerWelcomeCard
// ──────────────────────────────────────────────────────────

// Mock project store for listProjects
vi.mock("@/lib/projects/projectStore", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/projects/projectStore")>();
  return {
    ...actual,
    listProjects: vi.fn(() => Promise.resolve([])),
  };
});

describe("ViewerWelcomeCard", () => {
  beforeEach(() => {
    mockStoreState.currentProjectId = null;
    (mockStoreState as { furniture: unknown[] }).furniture = [];
    try {
      localStorage.removeItem("super-studio-welcome-dismissed-v1");
    } catch {
      // ignore
    }
  });

  it("shows when no project loaded, no furniture, no saved projects, not dismissed", async () => {
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await waitFor(() => {
      expect(container.textContent).toContain("Design a room in four steps");
    });
  });

  it("hides when currentProjectId is set", async () => {
    mockStoreState.currentProjectId = "p1";
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    // Should not render welcome text
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).not.toContain("Design a room");
  });

  it("hides when furniture count > 0", async () => {
    (mockStoreState as { furniture: unknown[] }).furniture = [{ id: "a" }];
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).not.toContain("Design a room");
  });

  it("hides when dismiss flag is set in localStorage", async () => {
    localStorage.setItem("super-studio-welcome-dismissed-v1", "1");
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).not.toContain("Design a room");
  });

  it("renders Generate and Plan links", async () => {
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await waitFor(() => {
      expect(container.textContent).toContain("Design a room in four steps");
    });
    const links = Array.from(container.querySelectorAll("a"));
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/generate");
    expect(hrefs).toContain("/planner");
  });
});
