/**
 * Smoke tests for the Python proxy helper.
 * Verifies: configured path, not-configured fallback, timeout propagation.
 */
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";

describe("proxyToPython", () => {
  const ORIGINAL_URL = process.env.ROOM_DIRECTOR_API_URL;

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    process.env.ROOM_DIRECTOR_API_URL = ORIGINAL_URL;
    vi.restoreAllMocks();
  });

  it("returns 503 when ROOM_DIRECTOR_API_URL is unset", async () => {
    delete process.env.ROOM_DIRECTOR_API_URL;
    const { proxyToPython, PYTHON_NOT_CONFIGURED } = await import(
      "@/lib/api/proxy"
    );
    const response = await proxyToPython({ path: "/design/explain" });
    expect(response.status).toBe(503);
    const body = await response.json();
    expect(body.error).toBe(PYTHON_NOT_CONFIGURED);
    expect(body.available).toBe(false);
  });

  it("includes extraFieldsWhenMissing in 503 body", async () => {
    delete process.env.ROOM_DIRECTOR_API_URL;
    const { proxyToPython } = await import("@/lib/api/proxy");
    const response = await proxyToPython({
      path: "/design/improve/ladder",
      extraFieldsWhenMissing: { steps: [] },
    });
    const body = await response.json();
    expect(body.steps).toEqual([]);
  });

  it("forwards a POST body and returns upstream JSON", async () => {
    process.env.ROOM_DIRECTOR_API_URL = "http://localhost:8000";
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ result: "ok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    const { proxyToPython } = await import("@/lib/api/proxy");
    const response = await proxyToPython({
      path: "/design/explain",
      body: { scene: { pieces: [] } },
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ result: "ok" });
    expect(global.fetch).toHaveBeenCalledWith(
      "http://localhost:8000/design/explain",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("returns 502 when fetch throws", async () => {
    process.env.ROOM_DIRECTOR_API_URL = "http://localhost:8000";
    global.fetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
    const { proxyToPython } = await import("@/lib/api/proxy");
    const response = await proxyToPython({ path: "/design/explain", body: {} });
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body.error).toBe("ECONNREFUSED");
  });
});
