/**
 * Analytics dashboard feature tests.
 * Covers telemetry persistence, subscription, and dashboard rendering.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, waitFor } from "@testing-library/react";

describe("telemetry persistence", () => {
  beforeEach(() => {
    vi.resetModules();
    // Stub out IDB so tests don't hang
    vi.stubGlobal("indexedDB", undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("exports persistence API", async () => {
    const mod = await import("@/lib/telemetry");
    expect(typeof mod.getPersistedEvents).toBe("function");
    expect(typeof mod.clearPersistedEvents).toBe("function");
    expect(typeof mod.subscribeEvents).toBe("function");
  });

  it("getPersistedEvents returns [] when IDB unavailable", async () => {
    const mod = await import("@/lib/telemetry");
    const events = await mod.getPersistedEvents();
    expect(Array.isArray(events)).toBe(true);
    expect(events).toHaveLength(0);
  });

  it("clearPersistedEvents is a safe no-op when IDB unavailable", async () => {
    const mod = await import("@/lib/telemetry");
    await expect(mod.clearPersistedEvents()).resolves.not.toThrow();
  });

  it("subscribeEvents returns an unsubscribe function", async () => {
    const mod = await import("@/lib/telemetry");
    const unsub = mod.subscribeEvents(() => {});
    expect(typeof unsub).toBe("function");
    expect(() => unsub()).not.toThrow();
  });

  it("track() fires subscribers with event", async () => {
    const mod = await import("@/lib/telemetry");
    const received: Array<{ name: string }> = [];
    const unsub = mod.subscribeEvents((e) => received.push({ name: e.name }));
    mod.track({ name: "page_view", props: { route: "/test" } });
    // Subscribers fire synchronously
    expect(received).toHaveLength(1);
    expect(received[0].name).toBe("page_view");
    unsub();
  });

  it("unsubscribe stops receiving events", async () => {
    const mod = await import("@/lib/telemetry");
    const received: unknown[] = [];
    const unsub = mod.subscribeEvents((e) => received.push(e));
    mod.track({ name: "page_view", props: { route: "/" } });
    unsub();
    mod.track({ name: "page_view", props: { route: "/generate" } });
    expect(received).toHaveLength(1);
  });
});

describe("AnalyticsDashboard component", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders nothing when open=false", async () => {
    const { AnalyticsDashboard } = await import(
      "@/components/shared/AnalyticsDashboard"
    );
    const { container } = render(
      <AnalyticsDashboard open={false} onClose={() => {}} />
    );
    expect(container.textContent).toBe("");
  });

  it("renders drawer with header when open=true", async () => {
    const { AnalyticsDashboard } = await import(
      "@/components/shared/AnalyticsDashboard"
    );
    const { container } = render(
      <AnalyticsDashboard open={true} onClose={() => {}} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Analytics");
    });
  });

  it("shows empty hint when no events", async () => {
    const { AnalyticsDashboard } = await import(
      "@/components/shared/AnalyticsDashboard"
    );
    const { container } = render(
      <AnalyticsDashboard open={true} onClose={() => {}} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("No events yet");
    });
  });

  it("close button fires onClose callback", async () => {
    const { AnalyticsDashboard } = await import(
      "@/components/shared/AnalyticsDashboard"
    );
    const onClose = vi.fn();
    const { container } = render(
      <AnalyticsDashboard open={true} onClose={onClose} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("Analytics");
    });
    const closeBtn = container.querySelector('button[aria-label="Close"]');
    expect(closeBtn).toBeTruthy();
    fireEvent.click(closeBtn!);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("updates live via subscribeEvents when new events arrive", async () => {
    const telemetry = await import("@/lib/telemetry");
    const { AnalyticsDashboard } = await import(
      "@/components/shared/AnalyticsDashboard"
    );
    const { container } = render(
      <AnalyticsDashboard open={true} onClose={() => {}} />
    );
    await waitFor(() => {
      expect(container.textContent).toContain("No events");
    });

    // Fire a new event — dashboard should subscribe and update
    telemetry.track({ name: "page_view", props: { route: "/generate" } });

    await waitFor(() => {
      expect(container.textContent).toContain("page_view");
    });
  });
});

describe("AnalyticsToggle component", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("question-mark key toggles the dashboard open", async () => {
    const { AnalyticsToggle } = await import(
      "@/components/shared/AnalyticsToggle"
    );
    const { container } = render(<AnalyticsToggle />);
    // Dashboard closed initially
    expect(container.textContent).not.toContain("Analytics");

    // Press ? → should open
    fireEvent.keyDown(window, { key: "?" });
    await waitFor(() => {
      expect(container.textContent).toContain("Analytics");
    });
  });

  it("does not toggle when typing in an input", async () => {
    const { AnalyticsToggle } = await import(
      "@/components/shared/AnalyticsToggle"
    );
    const { container } = render(<AnalyticsToggle />);
    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    fireEvent.keyDown(input, { key: "?" });
    expect(container.textContent).not.toContain("Analytics");
    input.remove();
  });
});
