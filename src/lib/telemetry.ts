/**
 * Telemetry scaffolding — a typed event registry with a pluggable provider,
 * plus optional IDB persistence with a rolling 500-event buffer.
 *
 * Defaults to a no-op provider. To wire a real analytics service (Segment,
 * PostHog, Mixpanel), call `setTelemetryProvider(yourProvider)` once during
 * app bootstrap. The rest of the app stays agnostic.
 *
 * IDB persistence is automatic (unless disabled). Events are stored locally
 * for the analytics dashboard to read. Rolling buffer caps at 500 events.
 *
 * Design principles:
 *   - Typed event registry: event names + prop shapes are defined in one place
 *     so call sites can't drift or misspell
 *   - Fire-and-forget: never awaits, never throws to caller
 *   - No-op by default: safe to leave unwired until analytics is chosen
 *   - Provider-agnostic: the provider interface is intentionally minimal
 *   - Local persistence: events also saved to IDB for in-app dashboard
 */

export type TelemetryEvent =
  // Navigation
  | { name: "page_view"; props: { route: string } }
  // Scene operations
  | { name: "scene_generated"; props: { prompt_length: number; duration_ms: number } }
  | { name: "scene_saved"; props: { project_id: string; source: "viewer" | "room-director"; item_count: number } }
  | { name: "scene_loaded"; props: { project_id: string; from_autosave: boolean } }
  // Bridge
  | { name: "bridge_open_studio"; props: { item_count: number } }
  | { name: "bridge_save_to_viewer"; props: { item_count: number } }
  // Panels
  | { name: "panel_used"; props: { panel: string; action: string } }
  // Planner
  | { name: "planner_fix_applied"; props: { fix_type: string; item_id?: string } }
  | { name: "planner_generated_arrangements"; props: { count: number; duration_ms: number } }
  // Budget
  | { name: "budget_optimized"; props: { budget: number; items_selected: number } }
  // Errors
  | { name: "error_caught"; props: { where: string; message: string } };

export interface TelemetryProvider {
  track(name: string, props: Record<string, unknown>): void;
  identify?(userId: string, traits?: Record<string, unknown>): void;
}

// Default: no-op. Safe to leave unwired.
const noopProvider: TelemetryProvider = {
  track: () => {
    /* no-op */
  },
};

let provider: TelemetryProvider = noopProvider;

/** Swap in a real analytics provider. Call once during app bootstrap. */
export function setTelemetryProvider(p: TelemetryProvider): void {
  provider = p;
}

/** Fire a typed event. Never throws. Fire-and-forget. */
export function track<E extends TelemetryEvent>(event: E): void {
  try {
    provider.track(event.name, event.props as Record<string, unknown>);
  } catch {
    // swallow — telemetry failures never affect user flow
  }

  // Also persist + notify subscribers
  const persisted: PersistedEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: event.name,
    props: event.props as Record<string, unknown>,
    timestamp: Date.now(),
  };
  void persistEvent(persisted);
  notifySubscribers(persisted);
}

/** Identify a user (optional). No-op if provider doesn't implement it. */
export function identify(userId: string, traits?: Record<string, unknown>): void {
  try {
    provider.identify?.(userId, traits);
  } catch {
    // swallow
  }
}

/** For tests — inspect what's been tracked. */
export function createInMemoryProvider(): {
  provider: TelemetryProvider;
  events: Array<{ name: string; props: Record<string, unknown> }>;
} {
  const events: Array<{ name: string; props: Record<string, unknown> }> = [];
  return {
    provider: {
      track: (name, props) => {
        events.push({ name, props });
      },
    },
    events,
  };
}

// ─── Local IDB persistence (rolling 500-event buffer) ──────────────────

export type PersistedEvent = {
  id: string;
  name: string;
  props: Record<string, unknown>;
  timestamp: number;
};

const ANALYTICS_DB = "super-studio-analytics";
const ANALYTICS_STORE = "events";
const MAX_PERSISTED_EVENTS = 500;

function openAnalyticsDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    const req = indexedDB.open(ANALYTICS_DB, 1);
    req.onerror = () => resolve(null);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ANALYTICS_STORE)) {
        const store = db.createObjectStore(ANALYTICS_STORE, { keyPath: "id" });
        store.createIndex("timestamp", "timestamp");
      }
    };
  });
}

async function persistEvent(event: PersistedEvent): Promise<void> {
  try {
    const db = await openAnalyticsDB();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(ANALYTICS_STORE, "readwrite");
      tx.objectStore(ANALYTICS_STORE).put(event);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });

    // Occasionally trim the buffer to stay within MAX_PERSISTED_EVENTS
    if (Math.random() < 0.02) {
      void trimBuffer();
    }
  } catch {
    // best effort
  }
}

async function trimBuffer(): Promise<void> {
  try {
    const db = await openAnalyticsDB();
    if (!db) return;
    const events = await getAllPersistedEventsFromDB(db);
    if (events.length <= MAX_PERSISTED_EVENTS) return;

    // Sort oldest first, delete until at 80% capacity
    events.sort((a, b) => a.timestamp - b.timestamp);
    const target = Math.floor(MAX_PERSISTED_EVENTS * 0.8);
    const toDelete = events.length - target;

    const tx = db.transaction(ANALYTICS_STORE, "readwrite");
    const store = tx.objectStore(ANALYTICS_STORE);
    for (let i = 0; i < toDelete; i++) {
      store.delete(events[i].id);
    }
  } catch {
    // best effort
  }
}

function getAllPersistedEventsFromDB(db: IDBDatabase): Promise<PersistedEvent[]> {
  return new Promise((resolve) => {
    const tx = db.transaction(ANALYTICS_STORE, "readonly");
    const req = tx.objectStore(ANALYTICS_STORE).getAll();
    req.onsuccess = () => resolve((req.result as PersistedEvent[]) ?? []);
    req.onerror = () => resolve([]);
  });
}

/** Read all persisted events (newest first). For the analytics dashboard. */
export async function getPersistedEvents(): Promise<PersistedEvent[]> {
  try {
    const db = await openAnalyticsDB();
    if (!db) return [];
    const events = await getAllPersistedEventsFromDB(db);
    return events.sort((a, b) => b.timestamp - a.timestamp);
  } catch {
    return [];
  }
}

/** Clear all persisted events. For a "clear log" button. */
export async function clearPersistedEvents(): Promise<void> {
  try {
    const db = await openAnalyticsDB();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(ANALYTICS_STORE, "readwrite");
      tx.objectStore(ANALYTICS_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // best effort
  }
}

// ─── Subscribers (for live-updating dashboard) ─────────────────────────

type EventSubscriber = (event: PersistedEvent) => void;
const subscribers = new Set<EventSubscriber>();

function notifySubscribers(event: PersistedEvent): void {
  for (const s of subscribers) {
    try {
      s(event);
    } catch {
      // one bad subscriber shouldn't stop others
    }
  }
}

/** Subscribe to new events fired via track(). Returns unsubscribe. */
export function subscribeEvents(handler: EventSubscriber): () => void {
  subscribers.add(handler);
  return () => {
    subscribers.delete(handler);
  };
}
