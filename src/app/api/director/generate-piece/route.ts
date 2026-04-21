/**
 * POST /api/director/generate-piece — single-piece 3D generation.
 *
 * Streams progress events for one piece (prompt → image → mesh).
 */

import { NextRequest, NextResponse } from "next/server";
import { getPythonUrl } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse | Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const pythonUrl = getPythonUrl();
  if (!pythonUrl) {
    return NextResponse.json(
      { error: "Python service not configured" },
      { status: 503 }
    );
  }

  try {
    const upstream = await fetch(`${pythonUrl}/design/generate-piece`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(body),
      signal: req.signal,
    });

    if (!upstream.ok || !upstream.body) {
      const text = await upstream.text().catch(() => "");
      return NextResponse.json(
        { error: `Python returned ${upstream.status}: ${text.slice(0, 200)}` },
        { status: upstream.status }
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Stream failed" },
      { status: 502 }
    );
  }
}
