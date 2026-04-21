/**
 * SSE retry logic tests for Turn 14 (Phase 2.5).
 *
 * Verifies that transient connection failures trigger retries with
 * exponential backoff, and that exhausted retries surface the final error.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startDesignStream } from "@/lib/director/streaming";

describe("startDesignStream — retry on transient failure", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("succeeds on first attempt when fetch succeeds", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.close();
      },
    });
    global.fetch = vi.fn(async () =>
      Promise.resolve({ ok: true, body, status: 200 } as unknown as Response)
    );

    const stream = startDesignStream({ prompt: "test" });
    const events: string[] = [];
    // Run until done
    const iterator = stream[Symbol.asyncIterator]();
    // Just consume first iteration
    const result = await iterator.next();
    // With empty body it completes immediately
    expect(result.done).toBe(true);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("retries on 503 and eventually bubbles up after max attempts", async () => {
    global.fetch = vi.fn(async () =>
      Promise.resolve({ ok: false, status: 503, body: null } as Response)
    );

    const stream = startDesignStream({ prompt: "test", maxRetries: 2 });
    const events: unknown[] = [];
    const iterator = stream[Symbol.asyncIterator]();

    // Collect yielded events (progress events for retries), advance timers
    const pump = async () => {
      for (let i = 0; i < 10; i++) {
        try {
          const p = iterator.next();
          await vi.runAllTimersAsync();
          const r = await p;
          if (r.done) return;
          events.push(r.value);
        } catch (err) {
          events.push({ error: (err as Error).message });
          return;
        }
      }
    };

    // Swallow the final rejection — it's expected
    await pump().catch(() => {});

    // Should have emitted at least one "reconnecting" progress event before throwing
    const hasReconnect = events.some(
      (e) =>
        typeof e === "object" &&
        e !== null &&
        "kind" in e &&
        (e as { kind: string }).kind === "progress" &&
        "stage" in e &&
        (e as { stage: string }).stage === "reconnecting"
    );
    expect(hasReconnect).toBe(true);

    // Should have thrown at the end
    const hasError = events.some(
      (e) => typeof e === "object" && e !== null && "error" in e
    );
    expect(hasError).toBe(true);

    // Should have made maxRetries + 1 fetch attempts
    expect((global.fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBe(3);
  });
});
