/**
 * UX Turn 1 tests: save state observable, SaveStateIndicator, ViewerWelcomeCard.
 * Not testing StudioAutoBridge directly — it runs a timeout that fires imperative
 * store mutations; integration-test territory. Its behavior is covered indirectly
 * by sceneBridge tests which we already have.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";

// ─── saveState observable ──────────────────────────────────────────────

describe("saveState observable", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("default state is idle", async () => {
    const mod = await import("@/lib/projects/saveState");
    expect(mod.getSaveState().state).toBe("idle");
  });

  it("setSaveState updates current state and notifies subscribers", async () => {
    const mod = await import("@/lib/projects/saveState");
    const received: string[] = [];
    mod.subscribeSaveState((s) => received.push(s));
    mod.setSaveState("dirty");
    mod.setSaveState("saving");
    mod.setSaveState("saved");
    // First received is the prime (idle), then 3 state changes
    expect(received).toEqual(["idle", "dirty", "saving", "saved"]);
  });

  it("unsubscribe stops receiving updates", async () => {
    const mod = await import("@/lib/projects/saveState");
    const received: string[] = [];
    const unsub = mod.subscribeSaveState((s) => received.push(s));
    unsub();
    mod.setSaveState("dirty");
    // Only the initial prime should be received
    expect(received).toEqual(["idle"]);
  });

  it("saved state sets savedAt timestamp", async () => {
    const mod = await import("@/lib/projects/saveState");
    const before = Date.now();
    mod.setSaveState("saved");
    const after = Date.now();
    const { savedAt } = mod.getSaveState();
    expect(savedAt).toBeDefined();
    expect(savedAt!).toBeGreaterThanOrEqual(before);
    expect(savedAt!).toBeLessThanOrEqual(after);
  });

  it("subscriber errors don't break other subscribers", async () => {
    const mod = await import("@/lib/projects/saveState");
    const good: string[] = [];
    mod.subscribeSaveState(() => {
      throw new Error("boom");
    });
    mod.subscribeSaveState((s) => good.push(s));
    mod.setSaveState("dirty");
    // Good subscriber still got called
    expect(good).toContain("dirty");
  });
});

// ─── SaveStateIndicator ────────────────────────────────────────────────

// Mock the store so we can control currentProjectId
const mockStoreState: Record<string, unknown> = { currentProjectId: null };
vi.mock("@/lib/store", () => ({
  useStore: (selector: (s: unknown) => unknown) => selector(mockStoreState),
}));

describe("SaveStateIndicator", () => {
  beforeEach(() => {
    mockStoreState.currentProjectId = null;
    vi.resetModules();
  });

  it("renders nothing when no project loaded", async () => {
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const { container } = render(<SaveStateIndicator />);
    expect(container.textContent?.trim()).toBe("");
  });

  it("shows 'Unsaved changes' when dirty with project loaded", async () => {
    mockStoreState.currentProjectId = "p1";
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const saveState = await import("@/lib/projects/saveState");
    const { container } = render(<SaveStateIndicator />);
    saveState.setSaveState("dirty");
    await waitFor(() => {
      expect(container.textContent).toContain("Unsaved");
    });
  });

  it("shows 'Saving…' during save", async () => {
    mockStoreState.currentProjectId = "p1";
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const saveState = await import("@/lib/projects/saveState");
    const { container } = render(<SaveStateIndicator />);
    saveState.setSaveState("saving");
    await waitFor(() => {
      expect(container.textContent).toContain("Saving");
    });
  });

  it("shows 'Saved Xm ago' after successful save", async () => {
    mockStoreState.currentProjectId = "p1";
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const saveState = await import("@/lib/projects/saveState");
    const { container } = render(<SaveStateIndicator />);
    saveState.setSaveState("saved");
    await waitFor(() => {
      expect(container.textContent).toContain("Saved");
    });
  });

  it("shows error state when save fails", async () => {
    mockStoreState.currentProjectId = "p1";
    const { SaveStateIndicator } = await import(
      "@/components/shared/SaveStateIndicator"
    );
    const saveState = await import("@/lib/projects/saveState");
    const { container } = render(<SaveStateIndicator />);
    saveState.setSaveState("error");
    await waitFor(() => {
      expect(container.textContent).toContain("Save failed");
    });
  });
});

// ─── ViewerWelcomeCard ─────────────────────────────────────────────────

// Mock project store for welcome card
vi.mock("@/lib/projects/projectStore", () => ({
  listProjects: vi.fn(() => Promise.resolve([])),
}));

describe("ViewerWelcomeCard", () => {
  beforeEach(() => {
    mockStoreState.currentProjectId = null;
    mockStoreState.furniture = [];
    try {
      localStorage.removeItem("super-studio-welcome-dismissed-v1");
    } catch {
      // ignore
    }
    vi.resetModules();
  });

  it("renders welcome card when user has no projects and no scene", async () => {
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await waitFor(() => {
      expect(container.textContent).toContain("Design a room in four steps");
    });
  });

  it("offers Generate and Plan starting points", async () => {
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await waitFor(() => {
      expect(container.textContent).toContain("Generate a room with AI");
      expect(container.textContent).toContain("Plan an arrangement");
    });
  });

  it("does not render when a project is loaded", async () => {
    mockStoreState.currentProjectId = "existing-project";
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    // Let useEffect settle
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).not.toContain("Design a room in four steps");
  });

  it("dismiss button persists dismissal", async () => {
    const { ViewerWelcomeCard } = await import(
      "@/components/viewer/ViewerWelcomeCard"
    );
    const { container } = render(<ViewerWelcomeCard />);
    await waitFor(() => {
      expect(container.textContent).toContain("Design a room in four steps");
    });
    const dismissBtn = container.querySelector(
      'button[aria-label="Dismiss welcome"]'
    );
    expect(dismissBtn).toBeTruthy();
    fireEvent.click(dismissBtn!);
    expect(localStorage.getItem("super-studio-welcome-dismissed-v1")).toBe("1");
  });
});
