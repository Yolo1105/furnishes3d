/**
 * Polish Turn 3 reliability tests.
 * Covers RouteErrorBoundary + GLB cache module.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import React from "react";
import { RouteErrorBoundary } from "@/components/shared/RouteErrorBoundary";

// --- RouteErrorBoundary ---

function Thrower({ message }: { message: string }): React.ReactElement {
  throw new Error(message);
}

describe("RouteErrorBoundary", () => {
  it("renders children when no error", () => {
    const { container } = render(
      <RouteErrorBoundary routeName="Test">
        <div>hello world</div>
      </RouteErrorBoundary>
    );
    expect(container.textContent).toContain("hello world");
  });

  it("renders friendly fallback when child throws", () => {
    // Silence React's expected error logging
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(
      <RouteErrorBoundary routeName="Viewer">
        <Thrower message="scene crashed" />
      </RouteErrorBoundary>
    );
    expect(container.textContent).toContain("Something broke on Viewer");
    expect(container.textContent).toContain("scene crashed");
    expect(container.textContent).toContain("Try again");
    expect(container.textContent).toContain("Reload page");
    expect(container.textContent).toContain("Home");
    spy.mockRestore();
  });
});

// --- GLB cache (module smoke) ---

describe("glb-cache module", () => {
  // jsdom's IndexedDB is incomplete and hangs on real ops — stub it out
  // so we test the graceful-fallback code paths.
  beforeEach(() => {
    vi.stubGlobal("indexedDB", undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exports expected API", async () => {
    const mod = await import("@/lib/glb-cache");
    expect(typeof mod.getCachedGLB).toBe("function");
    expect(typeof mod.cacheGLB).toBe("function");
    expect(typeof mod.getOrFetchGLB).toBe("function");
    expect(typeof mod.clearGLBCache).toBe("function");
    expect(typeof mod.getGLBCacheSize).toBe("function");
  });

  it("returns null from getCachedGLB when IndexedDB unavailable", async () => {
    const mod = await import("@/lib/glb-cache");
    const r = await mod.getCachedGLB("http://never-cached.example/foo.glb");
    expect(r).toBeNull();
  });

  it("getGLBCacheSize returns 0 without throwing when IDB unavailable", async () => {
    const mod = await import("@/lib/glb-cache");
    const size = await mod.getGLBCacheSize();
    expect(size).toBe(0);
  });

  it("cacheGLB is a no-op when IDB unavailable (does not throw)", async () => {
    const mod = await import("@/lib/glb-cache");
    const blob = new Blob([new Uint8Array([1, 2, 3])]);
    await expect(mod.cacheGLB("http://test.example/x.glb", blob)).resolves.not.toThrow();
  });
});
