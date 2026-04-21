/**
 * Polish Turn 5 tests: telemetry, tab coordination, onboarding.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";

// ─────────────────────────────────────────────────────────────────
// Telemetry
// ─────────────────────────────────────────────────────────────────

describe("telemetry", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("track() is a no-op when no provider is set", async () => {
    const mod = await import("@/lib/telemetry");
    // Should not throw
    expect(() =>
      mod.track({ name: "page_view", props: { route: "/" } })
    ).not.toThrow();
  });

  it("in-memory provider captures events", async () => {
    const mod = await import("@/lib/telemetry");
    const { provider, events } = mod.createInMemoryProvider();
    mod.setTelemetryProvider(provider);

    mod.track({ name: "page_view", props: { route: "/studio" } });
    mod.track({
      name: "scene_saved",
      props: { project_id: "p1", source: "viewer", item_count: 3 },
    });

    expect(events).toHaveLength(2);
    expect(events[0].name).toBe("page_view");
    expect(events[0].props.route).toBe("/studio");
    expect(events[1].props.item_count).toBe(3);
  });

  it("track() swallows provider errors silently", async () => {
    const mod = await import("@/lib/telemetry");
    mod.setTelemetryProvider({
      track: () => {
        throw new Error("boom");
      },
    });
    expect(() =>
      mod.track({ name: "page_view", props: { route: "/" } })
    ).not.toThrow();
  });

  it("identify() is a no-op if provider doesn't implement it", async () => {
    const mod = await import("@/lib/telemetry");
    mod.setTelemetryProvider({ track: () => {} });
    expect(() => mod.identify("user-123", { plan: "pro" })).not.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────
// Tab coordination
// ─────────────────────────────────────────────────────────────────

describe("tabCoordination", () => {
  it("exposes expected API", async () => {
    const mod = await import("@/lib/projects/tabCoordination");
    expect(typeof mod.broadcastProjectSaved).toBe("function");
    expect(typeof mod.broadcastProjectOpened).toBe("function");
    expect(typeof mod.broadcastProjectDeleted).toBe("function");
    expect(typeof mod.subscribeTabEvents).toBe("function");
    expect(typeof mod.__TAB_ID__).toBe("string");
  });

  it("broadcast functions don't throw when BroadcastChannel unavailable", async () => {
    const original = globalThis.BroadcastChannel;
    // @ts-expect-error deliberately stubbing global
    delete globalThis.BroadcastChannel;
    vi.resetModules();
    const mod = await import("@/lib/projects/tabCoordination");
    expect(() => mod.broadcastProjectSaved("abc")).not.toThrow();
    expect(() => mod.broadcastProjectOpened("abc")).not.toThrow();
    expect(() => mod.broadcastProjectDeleted("abc")).not.toThrow();
    // Restore
    if (original) globalThis.BroadcastChannel = original;
  });

  it("subscribe returns an unsubscribe function", async () => {
    const mod = await import("@/lib/projects/tabCoordination");
    const unsub = mod.subscribeTabEvents(() => {});
    expect(typeof unsub).toBe("function");
    expect(() => unsub()).not.toThrow();
  });
});

// ─────────────────────────────────────────────────────────────────
// Onboarding
// ─────────────────────────────────────────────────────────────────

describe("OnboardingTour", () => {
  beforeEach(() => {
    // Clear localStorage between tests
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
  });

  it("renders nothing when marked as completed", async () => {
    localStorage.setItem("super-studio-onboarding-v1", "1");
    const { OnboardingTour } = await import("@/components/shared/OnboardingTour");
    const { container } = render(<OnboardingTour />);
    // Give useEffect a chance to run
    await new Promise((r) => setTimeout(r, 10));
    expect(container.textContent).not.toContain("Welcome");
  });

  it("renders first step when not previously completed", async () => {
    localStorage.clear();
    const { OnboardingTour } = await import("@/components/shared/OnboardingTour");
    const { container } = render(<OnboardingTour />);
    await new Promise((r) => setTimeout(r, 10));
    expect(container.textContent).toContain("Welcome to Super Studio");
  });

  it("Next button advances steps", async () => {
    localStorage.clear();
    const { OnboardingTour } = await import("@/components/shared/OnboardingTour");
    const { container, getByText } = render(<OnboardingTour />);
    await new Promise((r) => setTimeout(r, 10));
    const next = getByText("Next");
    fireEvent.click(next);
    expect(container.textContent).toContain("Viewer — your 3D canvas");
  });

  it("final step button says 'Got it' and dismisses", async () => {
    localStorage.clear();
    const { OnboardingTour } = await import("@/components/shared/OnboardingTour");
    const { container } = render(<OnboardingTour />);
    await new Promise((r) => setTimeout(r, 10));
    // Click Next 4 times to get from step 0 → step 4
    for (let i = 0; i < 4; i++) {
      const nextBtns = Array.from(container.querySelectorAll("button")).filter(
        (b) => b.textContent?.trim() === "Next"
      );
      if (nextBtns.length > 0) fireEvent.click(nextBtns[0]);
      await new Promise((r) => setTimeout(r, 10));
    }
    // Should now show "Got it" on last step
    expect(container.textContent).toContain("Got it");

    // Clicking "Got it" should mark completed
    const gotIt = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Got it"
    );
    if (gotIt) fireEvent.click(gotIt);
    expect(localStorage.getItem("super-studio-onboarding-v1")).toBe("1");
  });

  it("resetOnboarding() clears the completion flag", async () => {
    localStorage.setItem("super-studio-onboarding-v1", "1");
    const { resetOnboarding } = await import("@/components/shared/OnboardingTour");
    resetOnboarding();
    expect(localStorage.getItem("super-studio-onboarding-v1")).toBeNull();
  });
});
