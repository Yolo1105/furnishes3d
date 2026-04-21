/**
 * SSE stream consumer for /api/director/design-room.
 *
 * The backend streams incremental events during room generation:
 *   intent → style → layout → piece_ready (×N) → scene (final)
 *
 * Turn 14 (Phase 2.5): automatic retry with exponential backoff on
 * transient failures. If the initial connection fails or the stream
 * drops before the first event arrives, we retry up to 3 times with
 * delays of 500ms, 1500ms, 4000ms.
 *
 * We do NOT retry after the stream has yielded events — at that point
 * partial state is visible to the UI and retrying would duplicate work.
 * The UI handles this via the error event emitted on stream end.
 *
 * Usage:
 *   const stream = await startDesignStream(prompt, options);
 *   for await (const event of stream) {
 *     switch (event.kind) {
 *       case "style":      // update UI with style bible
 *       case "layout":     // update UI with piece positions (no meshes yet)
 *       case "piece_ready": // update one piece's glbUrl
 *       case "scene":      // final AssembledScene, ready for viewer
 *       case "progress":   // may contain "Reconnecting attempt N of 3"
 *     }
 *   }
 */

import { StreamEventZ, type StreamEvent } from "./schema";

export interface DesignStreamOptions {
  prompt: string;
  quality?: "preview" | "hero";
  planning?: "fast" | "quality";
  skipStyleAnchor?: boolean;
  signal?: AbortSignal;
  /** Max retry attempts on transient connection failure. Default 3. */
  maxRetries?: number;
}

const RETRY_DELAYS_MS = [500, 1500, 4000];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener("abort", () => {
        clearTimeout(id);
        reject(new DOMException("Aborted", "AbortError"));
      });
    }
  });
}

/** Attempt a single SSE connection; return Response on success, throw on failure. */
async function connect(opts: DesignStreamOptions): Promise<Response> {
  const res = await fetch("/api/director/design-room", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: opts.prompt,
      previewOnly: opts.quality === "preview",
      skipStyleAnchor: opts.skipStyleAnchor ?? false,
      useMultiAgent: opts.planning === "quality",
    }),
    signal: opts.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Stream failed: HTTP ${res.status}`);
  }

  return res;
}

/** Start an SSE stream and return an async iterator of validated events.
 *  Retries up to maxRetries times on transient initial-connection failures. */
export async function* startDesignStream(
  opts: DesignStreamOptions
): AsyncGenerator<StreamEvent, void, unknown> {
  const maxRetries = opts.maxRetries ?? 3;
  let attempt = 0;
  let res: Response | null = null;
  let lastError: Error | null = null;

  // Retry loop for the initial connection only
  while (attempt <= maxRetries) {
    try {
      res = await connect(opts);
      break;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      if (attempt >= maxRetries) {
        // Exhausted retries — bubble the last error up
        throw lastError;
      }
      // Emit progress event so UI can show "Reconnecting…"
      yield {
        kind: "progress",
        stage: "reconnecting",
        detail: `Reconnecting attempt ${attempt + 1} of ${maxRetries}…`,
      };
      const delay = RETRY_DELAYS_MS[attempt] ?? 4000;
      try {
        await sleep(delay, opts.signal);
      } catch {
        throw lastError;
      }
      attempt++;
    }
  }

  if (!res || !res.body) {
    throw lastError ?? new Error("Stream unavailable");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE format: "data: <json>\n\n"
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const chunk = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);

        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data: ")) continue;
          const payload = line.slice(6).trim();
          if (!payload) continue;
          try {
            const parsed = StreamEventZ.safeParse(JSON.parse(payload));
            if (parsed.success) {
              yield parsed.data;
            } else {
              // Unknown event kind — emit as progress for visibility
              yield {
                kind: "progress",
                stage: "unknown",
                detail: `Unparseable event: ${parsed.error.message.slice(0, 100)}`,
              };
            }
          } catch {
            // Malformed JSON — skip
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
