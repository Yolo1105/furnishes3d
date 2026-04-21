import { NextRequest, NextResponse } from "next/server";
import { PLANNER_SYSTEM_PROMPT } from "@/lib/ai-planner/prompt";
import { PlanResponseZ, type Candidate } from "@/lib/ai-planner/schema";

/**
 * Multi-candidate arrangement endpoint.
 *
 * Request body (from the client):
 *   { context: string }
 *
 * Response body on success:
 *   { candidates: Candidate[] }
 *
 * We intentionally keep this endpoint thin: validation of moves against
 * the current scene and scoring happen on the client after the response
 * arrives, so the server doesn't need live store state.
 */
export async function POST(req: NextRequest) {
  try {
    const { context } = await req.json();
    if (typeof context !== "string" || context.length === 0) {
      return NextResponse.json(
        { error: "Missing context" },
        { status: 400 },
      );
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "ANTHROPIC_API_KEY not configured" },
        { status: 500 },
      );
    }

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 4096,
        system: PLANNER_SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `Here is the current scene and the user's requirements. Generate 3 to 5 diverse candidate arrangements.\n\n${context}`,
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return NextResponse.json(
        {
          error: `Anthropic API error: ${res.status}`,
          detail: errText.slice(0, 500),
        },
        { status: 502 },
      );
    }

    const data = await res.json();
    const text = data.content?.[0]?.text ?? "";

    // Strip accidental code fences defensively (model is told not to
    // emit them, but Sonnet occasionally does).
    const cleaned = text
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/```\s*$/, "");

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      return NextResponse.json(
        {
          error: "Model returned non-JSON",
          detail: cleaned.slice(0, 500),
        },
        { status: 502 },
      );
    }

    const result = PlanResponseZ.safeParse(parsed);
    if (!result.success) {
      return NextResponse.json(
        {
          error: "Model response did not match schema",
          detail: result.error.issues.slice(0, 4),
        },
        { status: 502 },
      );
    }

    const candidates: Candidate[] = result.data.candidates;
    return NextResponse.json({ candidates });
  } catch (err) {
    return NextResponse.json(
      { error: String(err) },
      { status: 500 },
    );
  }
}
