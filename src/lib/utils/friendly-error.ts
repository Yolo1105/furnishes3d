/**
 * friendlyError — translate technical error strings from proxy routes into
 * user-actionable messages. Handles the common cases; falls through to the
 * original message for anything unrecognized.
 */

const TRANSLATIONS: Array<[RegExp, string]> = [
  [
    /python service not configured/i,
    "Backend not reachable. Is the Python service running on port 8000? See README → Local development.",
  ],
  [
    /python returned 502|python unreachable|ECONNREFUSED|fetch failed/i,
    "Can't reach the Python backend. Check that `uvicorn` is running.",
  ],
  [
    /anthropic.*api.*key|claude.*(not configured|missing)/i,
    "Claude API key missing. Set ANTHROPIC_API_KEY on the backend and restart it.",
  ],
  [
    /fal.*api.*key|fal.*(not configured|missing)/i,
    "fal.ai key missing. Set FAL_API_KEY in `.env.local` and restart `npm run dev`.",
  ],
  [
    /timeout|timed? out|AbortError/i,
    "Request took too long. The backend may be busy — try again in a moment.",
  ],
  [
    /rate.?limit/i,
    "You're generating too quickly. Wait a minute and try again.",
  ],
];

export function friendlyError(raw: string | null | undefined): string {
  if (!raw) return "Something went wrong — please try again.";
  for (const [pattern, message] of TRANSLATIONS) {
    if (pattern.test(raw)) return message;
  }
  return raw;
}
