/**
 * Rate limiter — IP-based token bucket.
 *
 * Why this matters:
 *   A single abusive user calling /api/design-room in a loop costs
 *   $2.87/request. Without a limit, one hour of abuse = $1000+.
 *
 * Strategy: per-IP token buckets. Pipeline runs are expensive; we
 * allow 5 per hour by default. Per-piece regeneration is cheaper,
 * allowed 50 per hour. Tune via env.
 *
 * Scope:
 *   Uses in-memory Map by default (per-instance state). If you deploy
 *   multiple instances, use Redis-backed by passing in a Redis Cache.
 *   For a single Vercel/Railway deploy, in-memory is fine until ~10k
 *   users/day.
 *
 * What this does NOT protect against:
 *   - Distributed abuse from many IPs (need Cloudflare or similar)
 *   - Users on shared IP (office networks — legitimate users may hit
 *     the limit). Trade-off; accept.
 */

import "server-only";

type Bucket = {
  tokens: number;
  lastRefill: number;
};

export class TokenBucketLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private capacity: number,
    private refillPerSecond: number
  ) {}

  /**
   * Try to take one token for `key`. Returns true if allowed.
   * Call this at the top of any expensive API route.
   */
  tryTake(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = Date.now();
    let bucket = this.buckets.get(key);

    if (!bucket) {
      bucket = { tokens: this.capacity, lastRefill: now };
      this.buckets.set(key, bucket);
    }

    // Refill based on elapsed time
    const elapsedSec = (now - bucket.lastRefill) / 1000;
    bucket.tokens = Math.min(
      this.capacity,
      bucket.tokens + elapsedSec * this.refillPerSecond
    );
    bucket.lastRefill = now;

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const needed = 1 - bucket.tokens;
    const retryAfterSeconds = Math.ceil(needed / this.refillPerSecond);
    return { allowed: false, retryAfterSeconds };
  }

  // Periodic cleanup — prevents unbounded Map growth
  cleanup(): void {
    const now = Date.now();
    const staleAfter = 60 * 60 * 1000; // 1 hour
    for (const [key, bucket] of this.buckets.entries()) {
      if (now - bucket.lastRefill > staleAfter) {
        this.buckets.delete(key);
      }
    }
  }
}

// ----------------------------------------------------------------------
// Default limiters — sized for per-instance use
// ----------------------------------------------------------------------

/** Full pipeline: 5 per hour (1 per 12 min). Override via env. */
const pipelineCapacity = Number(process.env.RATE_LIMIT_PIPELINE ?? 5);
const pipelineRefill = pipelineCapacity / 3600; // per second

/** Single-piece regen: 50 per hour. */
const pieceCapacity = Number(process.env.RATE_LIMIT_PIECE ?? 50);
const pieceRefill = pieceCapacity / 3600;

export const pipelineLimiter = new TokenBucketLimiter(
  pipelineCapacity,
  pipelineRefill
);
export const pieceLimiter = new TokenBucketLimiter(
  pieceCapacity,
  pieceRefill
);

// Periodic cleanup — runs every 5 min in long-lived processes
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    pipelineLimiter.cleanup();
    pieceLimiter.cleanup();
  }, 5 * 60 * 1000);
}

// ----------------------------------------------------------------------
// Next.js Request helper
// ----------------------------------------------------------------------

/**
 * Extract client IP from a Next.js Request. Tries the common headers
 * set by Vercel, Railway, Cloudflare, etc.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();

  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();

  const cfIp = req.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();

  return "unknown";
}

/**
 * One-liner to check rate limit. Returns null if allowed, or a 429
 * Response if not. Usage:
 *
 *   const blocked = checkRateLimit(req, pipelineLimiter);
 *   if (blocked) return blocked;
 */
export function checkRateLimit(
  req: Request,
  limiter: TokenBucketLimiter
): Response | null {
  const ip = getClientIp(req);
  const { allowed, retryAfterSeconds } = limiter.tryTake(ip);

  if (allowed) return null;

  return new Response(
    JSON.stringify({
      error: "Rate limit exceeded",
      retry_after_seconds: retryAfterSeconds,
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}
