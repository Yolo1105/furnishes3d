/**
 * Client-side SSE event stream parser.
 *
 * Next.js doesn't expose EventSource inside fetch-with-stream responses,
 * so we parse the SSE wire format manually. This helper wraps a
 * ReadableStream and yields parsed events.
 *
 * Usage:
 *   const response = await fetch('/api/design-room', {...});
 *   for await (const event of parseSSE<StreamEvent>(response.body!)) {
 *     handleEvent(event);
 *   }
 */

export async function* parseSSE<T = unknown>(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<T, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE events are separated by "\n\n"
      const events = buffer.split("\n\n");
      buffer = events.pop() ?? ""; // incomplete last event

      for (const rawEvent of events) {
        const line = rawEvent.trim();
        if (!line.startsWith("data: ")) continue;

        const payload = line.slice(6);
        if (payload === "[DONE]") return;

        try {
          yield JSON.parse(payload) as T;
        } catch (err) {
          console.warn("[sse] failed to parse event:", payload, err);
        }
      }
    }

    // Flush any remaining buffered event on stream close
    if (buffer.trim().startsWith("data: ")) {
      const payload = buffer.trim().slice(6);
      if (payload !== "[DONE]") {
        try {
          yield JSON.parse(payload) as T;
        } catch {
          // ignore trailing garbage
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}
