import { NextRequest, NextResponse } from "next/server";

const SYSTEM_PROMPT = `You are an interior design assistant. The user describes changes to their apartment layout.
Respond with JSON: { "reply": "...", "actions": [...] }
Actions: move(id,x,z), rotate(id,rotation), delete(id), duplicate(id), setVisibility(id,visible)
If you cannot fulfill the request, return an empty actions array and explain in the reply.
Keep replies under 100 words. Only reference item IDs that exist in the scene context.`;

export async function POST(req: NextRequest) {
  try {
    const { message, context, history } = await req.json();
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "ANTHROPIC_API_KEY not configured" }, { status: 500 });
    }

    const messages = [
      ...(history ?? []).slice(-6).map((m: any) => ({ role: m.role, content: m.content })),
      { role: "user", content: `Scene context:\n${context ?? "(empty)"}\n\nRequest: ${message}` },
    ];

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages,
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      return NextResponse.json({ error: `Anthropic API error: ${res.status}` }, { status: 502 });
    }

    const data = await res.json();
    const text = data.content?.[0]?.text ?? "";

    try {
      const parsed = JSON.parse(text);
      return NextResponse.json(parsed);
    } catch {
      return NextResponse.json({ reply: text, actions: [] });
    }
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
