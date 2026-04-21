/**
 * Shared helper for Next.js → Python backend proxy routes.
 *
 * Every /api/director/* route that forwards to the Python service uses the
 * same pattern. This helper centralizes it so:
 *   - The "service not configured" error message is one string
 *   - Timeout defaults are consistent
 *   - If the proxy pattern needs to change, one edit
 *
 * Individual routes remain responsible for validating their own request
 * bodies, because body shapes differ per endpoint.
 */

import { NextResponse } from "next/server";

export const PYTHON_NOT_CONFIGURED = "Python service not configured";

export function getPythonUrl(): string | null {
  return process.env.ROOM_DIRECTOR_API_URL || null;
}

export function notConfiguredResponse(
  extraFields?: Record<string, unknown>
): NextResponse {
  return NextResponse.json(
    { error: PYTHON_NOT_CONFIGURED, available: false, ...extraFields },
    { status: 503 }
  );
}

export type ProxyOptions = {
  path: string;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  timeoutMs?: number;
  extraFieldsWhenMissing?: Record<string, unknown>;
};

export async function proxyToPython(
  opts: ProxyOptions
): Promise<NextResponse> {
  const pythonUrl = getPythonUrl();
  if (!pythonUrl) return notConfiguredResponse(opts.extraFieldsWhenMissing);

  const method = opts.method ?? "POST";
  const timeoutMs = opts.timeoutMs ?? 20_000;

  try {
    const init: RequestInit = {
      method,
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (opts.body !== undefined && method !== "GET") {
      init.headers = { "Content-Type": "application/json" };
      init.body = JSON.stringify(opts.body);
    }
    const res = await fetch(`${pythonUrl}${opts.path}`, init);
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    }
    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: { "content-type": contentType || "text/plain" },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Python unreachable",
        available: false,
      },
      { status: 502 }
    );
  }
}
