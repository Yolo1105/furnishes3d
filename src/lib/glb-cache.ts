/**
 * GLB blob cache — stores fetched GLB binary data in IndexedDB keyed
 * by the GLB URL, so saved generated projects don't re-download every
 * mesh on reload.
 *
 * Why: generated pieces from fal.ai have signed URLs that may expire,
 * AND each mesh is 100KB–2MB. Reloading a project with 8 pieces that
 * had to re-fetch every mesh is a 10-20 second hit.
 *
 * Cache strategy:
 * - Key: the full GLB URL (signed URLs are long but stable per-session)
 * - Value: { blob, cachedAt, expiresAt, bytes }
 * - TTL: 30 days from cache time (generated meshes rarely change once made)
 * - Eviction: LRU when total cache size exceeds 100MB
 *
 * Only the primitives live here — wiring into useGLTF uses `getCachedGLB()`
 * which returns a blob URL we can hand to drei. If the cache miss happens,
 * we just use the original URL and let drei fetch normally (no change in
 * behavior).
 */

const DB_NAME = "super-studio-glb-cache";
const DB_VERSION = 1;
const STORE = "glbs";
const MAX_CACHE_BYTES = 100 * 1024 * 1024; // 100 MB
const TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

type CacheEntry = {
  url: string;
  blob: Blob;
  cachedAt: number;
  expiresAt: number;
  bytes: number;
  lastAccess: number;
};

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "url" });
        store.createIndex("lastAccess", "lastAccess");
        store.createIndex("expiresAt", "expiresAt");
      }
    };
  });
}

async function idbGet(url: string): Promise<CacheEntry | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(url);
      req.onsuccess = () => resolve((req.result as CacheEntry) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPut(entry: CacheEntry): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best-effort — caching failures shouldn't break anything
  }
}

async function idbUpdateAccessTime(url: string): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const entry = (await new Promise<CacheEntry | null>((r) => {
      const req = store.get(url);
      req.onsuccess = () => r((req.result as CacheEntry) ?? null);
      req.onerror = () => r(null);
    })) as CacheEntry | null;
    if (entry) {
      entry.lastAccess = Date.now();
      store.put(entry);
    }
  } catch {
    // best-effort
  }
}

/** Get a cached GLB as a Blob URL, or null if not cached / expired. */
export async function getCachedGLB(url: string): Promise<string | null> {
  const entry = await idbGet(url);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    // Expired — don't use it
    return null;
  }
  // Fire-and-forget update of access time for LRU
  void idbUpdateAccessTime(url);
  return URL.createObjectURL(entry.blob);
}

/** Cache a fetched GLB. No-op on failure. */
export async function cacheGLB(url: string, blob: Blob): Promise<void> {
  const now = Date.now();
  const entry: CacheEntry = {
    url,
    blob,
    cachedAt: now,
    expiresAt: now + TTL_MS,
    bytes: blob.size,
    lastAccess: now,
  };
  await idbPut(entry);
  // Periodic eviction — run 1/20 of the time
  if (Math.random() < 0.05) {
    void evictIfOversize();
  }
}

/** LRU eviction when total cache exceeds MAX_CACHE_BYTES. */
async function evictIfOversize(): Promise<void> {
  try {
    const db = await openDB();
    const entries: CacheEntry[] = await new Promise((r) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => r((req.result as CacheEntry[]) ?? []);
      req.onerror = () => r([]);
    });
    const total = entries.reduce((sum, e) => sum + e.bytes, 0);
    if (total <= MAX_CACHE_BYTES) return;

    // Sort by oldest access first, delete until under limit
    entries.sort((a, b) => a.lastAccess - b.lastAccess);
    let remaining = total;
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const e of entries) {
      if (remaining <= MAX_CACHE_BYTES * 0.8) break; // target 80% of max
      store.delete(e.url);
      remaining -= e.bytes;
    }
  } catch {
    // best-effort
  }
}

/** Convenience: fetch + cache + return blob URL. Falls back to original URL on any failure. */
export async function getOrFetchGLB(url: string): Promise<string> {
  const cached = await getCachedGLB(url);
  if (cached) return cached;

  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const blob = await res.blob();
    await cacheGLB(url, blob);
    return URL.createObjectURL(blob);
  } catch {
    return url;
  }
}

/** Clear all cached GLBs — useful for settings "clear cache" button. */
export async function clearGLBCache(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // best-effort
  }
}

/** Get total cache size in bytes (for settings UI). */
export async function getGLBCacheSize(): Promise<number> {
  try {
    const db = await openDB();
    const entries: CacheEntry[] = await new Promise((r) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => r((req.result as CacheEntry[]) ?? []);
      req.onerror = () => r([]);
    });
    return entries.reduce((sum, e) => sum + e.bytes, 0);
  } catch {
    return 0;
  }
}
