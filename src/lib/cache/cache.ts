/**
 * Cache layer — interface + two implementations.
 *
 * Why we need this:
 *   Every pipeline run regenerates the style anchor, per-piece 2D images,
 *   and sometimes the same GLBs. At $2.87/room, 50% cache hits save ~$1.40.
 *
 * Keys to cache:
 *   - Style anchor images (key: hash of StyleBible)
 *   - Per-piece 2D images (key: hash of piece description + style)
 *   - Scene graphs (key: hash of prompt)
 *   - GLB URLs per (2D-image-url, provider, tier)
 *
 * Two implementations:
 *   1. MapCache: in-memory, per-process. Fine for single-instance dev.
 *   2. RedisCache: distributed, survives restarts. Turn on by setting
 *      REDIS_URL env var. Uses the `redis` npm package (not installed
 *      by default — user adds it if they want Redis).
 *
 * TTL defaults:
 *   - Style anchors: 1 hour (users iterate on similar styles)
 *   - Per-piece 2D: 1 hour
 *   - GLBs: 24 hours (expensive to regenerate)
 *   - Scene graphs: 5 minutes (prompts change meaningfully often)
 */

import "server-only";

import crypto from "node:crypto";

export type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

export interface Cache {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
}

// ======================================================================
// MapCache — in-memory, per-process
// ======================================================================

export class MapCache implements Cache {
  private store = new Map<string, CacheEntry<unknown>>();
  private maxEntries: number;

  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    // LRU eviction when over capacity
    if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest) this.store.delete(oldest);
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async clear(): Promise<void> {
    this.store.clear();
  }
}

// ======================================================================
// RedisCache — distributed, optional
// ======================================================================

/**
 * Redis cache. Only used if REDIS_URL is set.
 *
 * Usage: `npm install redis` and set `REDIS_URL=redis://...`.
 * If the `redis` package isn't installed, this class gracefully falls
 * back to MapCache at runtime.
 */
export class RedisCache implements Cache {
  private client: Awaited<ReturnType<typeof this.lazyLoadClient>> | null = null;
  private fallback = new MapCache();

  async lazyLoadClient() {
    try {
      // Dynamic import avoids type errors when `redis` isn't installed.
      // @ts-expect-error -- redis is an optional peer dependency
      const redis = await import("redis").catch(() => null);
      if (!redis) return null;
      const client = redis.createClient({ url: process.env.REDIS_URL });
      client.on("error", (err: unknown) =>
        console.warn("[redis-cache] error:", err)
      );
      await client.connect();
      return client;
    } catch (err) {
      console.warn("[redis-cache] init failed, using MapCache fallback:", err);
      return null;
    }
  }

  private async ensureClient() {
    if (this.client !== null) return this.client;
    this.client = await this.lazyLoadClient();
    return this.client;
  }

  async get<T>(key: string): Promise<T | null> {
    const client = await this.ensureClient();
    if (!client) return this.fallback.get<T>(key);
    try {
      const raw = await client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return this.fallback.get<T>(key);
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const client = await this.ensureClient();
    if (!client) return this.fallback.set(key, value, ttlSeconds);
    try {
      await client.setEx(key, ttlSeconds, JSON.stringify(value));
    } catch {
      await this.fallback.set(key, value, ttlSeconds);
    }
  }

  async delete(key: string): Promise<void> {
    const client = await this.ensureClient();
    if (!client) return this.fallback.delete(key);
    try {
      await client.del(key);
    } catch {
      await this.fallback.delete(key);
    }
  }

  async clear(): Promise<void> {
    const client = await this.ensureClient();
    if (!client) return this.fallback.clear();
    try {
      await client.flushDb();
    } catch {
      await this.fallback.clear();
    }
  }
}

// ======================================================================
// Global cache instance
// ======================================================================

let _cache: Cache | null = null;

export function getCache(): Cache {
  if (_cache) return _cache;
  if (process.env.REDIS_URL) {
    _cache = new RedisCache();
    console.log("[cache] using Redis");
  } else {
    _cache = new MapCache(500);
    console.log("[cache] using in-memory Map");
  }
  return _cache;
}

// ======================================================================
// Key builders — deterministic hashes of input data
// ======================================================================

function sha(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex").slice(0, 16);
}

export const CacheKeys = {
  sceneGraph: (prompt: string): string =>
    `sg:${sha(prompt.trim().toLowerCase())}`,

  styleAnchor: (styleBibleJson: string): string =>
    `sa:${sha(styleBibleJson)}`,

  piece2d: (description: string, styleBibleJson: string): string =>
    `p2d:${sha(description + "::" + styleBibleJson)}`,

  glb: (imageUrl: string, provider: string, tier: string): string =>
    `glb:${sha(imageUrl + "::" + provider + "::" + tier)}`,
};

export const CacheTTLs = {
  sceneGraph: 5 * 60, // 5 min
  styleAnchor: 60 * 60, // 1 hour
  piece2d: 60 * 60, // 1 hour
  glb: 24 * 60 * 60, // 24 hours
};
