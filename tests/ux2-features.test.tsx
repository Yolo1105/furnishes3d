/**
 * UX Turn 2 tests — ProjectDrawer + ProjectDrawerProvider.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";
import React from "react";

// ──────────────────────────────────────────────────────────────
// Mock layer — project store + lifecycle + tab coordination
// ──────────────────────────────────────────────────────────────

const mockListProjects = vi.fn();
const mockDeleteProject = vi.fn();
const mockLoadProjectIntoStore = vi.fn();

vi.mock("@/lib/projects/projectStore", () => ({
  listProjects: () => mockListProjects(),
  deleteProject: () => mockDeleteProject(),
}));

vi.mock("@/lib/projects/projectLifecycle", () => ({
  loadProjectIntoStore: (id: string) => mockLoadProjectIntoStore(id),
}));

vi.mock("@/lib/projects/tabCoordination", () => ({
  subscribeTabEvents: () => () => {},
}));

const storeState = {
  currentProjectId: null as string | null,
  setCurrentProject: vi.fn(),
};
vi.mock("@/lib/store", () => ({
  useStore: Object.assign(
    (selector: (s: unknown) => unknown) => selector(storeState),
    { getState: () => storeState }
  ),
}));

// ──────────────────────────────────────────────────────────────
// ProjectDrawer
// ──────────────────────────────────────────────────────────────

describe("ProjectDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeState.currentProjectId = null;
  });

  it("renders nothing when open=false", async () => {
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={false} onClose={() => {}} />
    );
    expect(container.textContent).toBe("");
  });

  it("shows empty hint when no projects exist", async () => {
    mockListProjects.mockResolvedValue([]);
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={true} onClose={() => {}} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("No projects yet");
    });
  });

  it("groups projects by source (generated vs viewer-native)", async () => {
    mockListProjects.mockResolvedValue([
      {
        id: "a",
        name: "Moody library",
        itemCount: 5,
        updatedAt: Date.now(),
        sceneSource: "room-director",
      },
      {
        id: "b",
        name: "My edits",
        itemCount: 3,
        updatedAt: Date.now(),
        sceneSource: "viewer",
      },
    ]);
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={true} onClose={() => {}} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Generated rooms");
      expect(container.textContent).toContain("Edited in viewer");
      expect(container.textContent).toContain("Moody library");
      expect(container.textContent).toContain("My edits");
    });
  });

  it("marks the current project with a 'Current' badge", async () => {
    storeState.currentProjectId = "a";
    mockListProjects.mockResolvedValue([
      {
        id: "a",
        name: "Current one",
        itemCount: 5,
        updatedAt: Date.now(),
        sceneSource: "room-director",
      },
    ]);
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={true} onClose={() => {}} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Current");
    });
  });

  it("clicking a project triggers load + close", async () => {
    mockListProjects.mockResolvedValue([
      {
        id: "p1",
        name: "Hello",
        itemCount: 2,
        updatedAt: Date.now(),
        sceneSource: "viewer",
      },
    ]);
    mockLoadProjectIntoStore.mockResolvedValue(true);
    const onClose = vi.fn();
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={true} onClose={onClose} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Hello");
    });
    const btn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Hello")
    );
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
    await waitFor(() => {
      expect(mockLoadProjectIntoStore).toHaveBeenCalledWith("p1");
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("close button fires onClose", async () => {
    mockListProjects.mockResolvedValue([]);
    const onClose = vi.fn();
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={true} onClose={onClose} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Projects");
    });
    const closeBtn = container.querySelector('button[aria-label="Close"]');
    expect(closeBtn).toBeTruthy();
    fireEvent.click(closeBtn!);
    expect(onClose).toHaveBeenCalled();
  });

  it("New button clears current project and closes", async () => {
    mockListProjects.mockResolvedValue([]);
    const onClose = vi.fn();
    const { ProjectDrawer } = await import(
      "@/components/shared/ProjectDrawer"
    );
    const { container } = render(
      <ProjectDrawer open={true} onClose={onClose} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Projects");
    });
    const newBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim().startsWith("New") || b.textContent?.trim() === "New"
    );
    expect(newBtn).toBeTruthy();
    fireEvent.click(newBtn!);
    expect(storeState.setCurrentProject).toHaveBeenCalledWith(null, "", null);
    expect(onClose).toHaveBeenCalled();
  });
});

// ──────────────────────────────────────────────────────────────
// ProjectDrawerProvider — keyboard shortcut
// ──────────────────────────────────────────────────────────────

describe("ProjectDrawerProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListProjects.mockResolvedValue([]);
  });

  it("Ctrl+O toggles the drawer", async () => {
    const { ProjectDrawerProvider } = await import(
      "@/components/shared/ProjectDrawerProvider"
    );
    const { container } = render(
      <ProjectDrawerProvider>
        <div>app</div>
      </ProjectDrawerProvider>
    );
    // Drawer closed initially
    expect(container.textContent).not.toContain("No projects yet");
    // Press Ctrl+O → open
    fireEvent.keyDown(window, { key: "o", ctrlKey: true });
    await waitFor(() => {
      expect(container.textContent).toContain("Projects");
    });
  });

  it("⌘+O also toggles the drawer", async () => {
    const { ProjectDrawerProvider } = await import(
      "@/components/shared/ProjectDrawerProvider"
    );
    const { container } = render(
      <ProjectDrawerProvider>
        <div>app</div>
      </ProjectDrawerProvider>
    );
    fireEvent.keyDown(window, { key: "o", metaKey: true });
    await waitFor(() => {
      expect(container.textContent).toContain("Projects");
    });
  });

  it("does not toggle when typing in an input", async () => {
    const { ProjectDrawerProvider } = await import(
      "@/components/shared/ProjectDrawerProvider"
    );
    const { container } = render(
      <ProjectDrawerProvider>
        <div>app</div>
      </ProjectDrawerProvider>
    );
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: "o", ctrlKey: true });
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).not.toContain("No projects yet");
    input.remove();
  });
});

// ──────────────────────────────────────────────────────────────
// Studio tab labels
// ──────────────────────────────────────────────────────────────

describe("Studio tab labels", () => {
  it("generate tab displays as 'Pieces'", async () => {
    const mod = await import("@/lib/studio/studio-types");
    expect(mod.STUDIO_TAB_LABELS.generate).toBe("Pieces");
  });

  it("room tab displays as 'Room'", async () => {
    const mod = await import("@/lib/studio/studio-types");
    expect(mod.STUDIO_TAB_LABELS.room).toBe("Room");
  });

  it("all tabs have labels", async () => {
    const mod = await import("@/lib/studio/studio-types");
    for (const t of mod.STUDIO_TAB_ORDER) {
      expect(mod.STUDIO_TAB_LABELS[t]).toBeTruthy();
      expect(typeof mod.STUDIO_TAB_LABELS[t]).toBe("string");
    }
  });
});
