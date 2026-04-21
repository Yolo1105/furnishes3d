/**
 * Phase 2.5 fix verification tests.
 *
 * Not full browser tests — these verify the modules load without breaking
 * and their key behavioral branches resolve.
 */
import { describe, it, expect, vi } from "vitest";

// Mock drei's useGLTF so we don't need actual GLB loading in the test env
vi.mock("@react-three/drei", () => ({
  useGLTF: vi.fn(() => ({
    scene: { clone: () => ({ position: { sub: vi.fn() }, scale: { set: vi.fn() } }) },
  })),
}));

vi.mock("@react-three/fiber", () => ({}));

describe("Phase 2.5 — GeneratedPieceMesh", () => {
  it("module loads without errors", async () => {
    const mod = await import("@/components/viewer/GeneratedPieceMesh");
    expect(mod.GeneratedPieceMesh).toBeDefined();
    expect(typeof mod.GeneratedPieceMesh).toBe("function");
  });
});

describe("Phase 2.5 — SavedRoomsList unified", () => {
  it("imports without errors (now uses IDB, not /api/rooms)", async () => {
    const mod = await import("@/components/studio/shared/SavedRoomsList");
    expect(mod.SavedRoomsList).toBeDefined();
  });

  it("does not fetch from /api/rooms", async () => {
    // Read source to verify no fetch call remains
    const fs = await import("fs");
    const path = await import("path");
    const filepath = path.resolve(
      __dirname,
      "../src/components/studio/shared/SavedRoomsList.tsx"
    );
    const source = fs.readFileSync(filepath, "utf8");
    expect(source).not.toContain('fetch("/api/rooms"');
    expect(source).toContain("listProjects");
  });
});

describe("Phase 2.5 — hook URLs use /api/director/* proxies", () => {
  it("use-variants posts to /api/director/variants", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filepath = path.resolve(__dirname, "../src/hooks/use-variants.ts");
    const source = fs.readFileSync(filepath, "utf8");
    expect(source).toContain("/api/director/variants");
  });

  it("use-what-if posts to /api/director/what-if/*", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filepath = path.resolve(__dirname, "../src/hooks/use-what-if.ts");
    const source = fs.readFileSync(filepath, "utf8");
    expect(source).toContain("/api/director/what-if/");
    expect(source).not.toMatch(/fetch\("\/api\/what-if/);
  });

  it("use-history posts to /api/director/history/*", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filepath = path.resolve(__dirname, "../src/hooks/use-history.ts");
    const source = fs.readFileSync(filepath, "utf8");
    expect(source).toContain("/api/director/history/");
  });
});

describe("Phase 2.5 — /generate cross-link", () => {
  it("PromptComposer includes Refine in Studio button", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const filepath = path.resolve(
      __dirname,
      "../src/components/generate/PromptComposer.tsx"
    );
    const source = fs.readFileSync(filepath, "utf8");
    expect(source).toContain("Refine in Studio");
    expect(source).toContain("openInStudio");
  });
});
