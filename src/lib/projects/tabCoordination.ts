"use client";

/**
 * Multi-tab coordination via BroadcastChannel.
 *
 * Solves: when a user opens super-studio in two browser tabs and edits
 * the same project in both, autosave races can corrupt state (last-write-wins
 * without warning).
 *
 * Solution: a named channel that tabs use to announce meaningful events.
 * Each tab listens for events from siblings and reacts:
 *   - project_saved → refresh listProjects() cache
 *   - project_opened → show toast "This project is open in another tab"
 *   - project_deleted → if this tab has it open, warn the user
 *
 * Design: this is purely advisory. The IDB layer is still the source of
 * truth. Broadcasts don't carry payload — they're just nudges to re-read
 * from IDB. This avoids state-sync bugs between tabs.
 *
 * Fallback: if BroadcastChannel is unavailable (Safari < 15.4, some embedded
 * webviews), everything still works — tabs just don't coordinate. No degradation
 * in single-tab usage.
 */

const CHANNEL_NAME = "super-studio-tabs";

type TabEvent =
  | { kind: "project_saved"; projectId: string; tabId: string }
  | { kind: "project_opened"; projectId: string; tabId: string }
  | { kind: "project_deleted"; projectId: string; tabId: string };

type TabEventHandler = (event: TabEvent) => void;

// Each tab gets a unique ID so it can ignore its own broadcasts
const TAB_ID =
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}`;

let channel: BroadcastChannel | null = null;
const handlers = new Set<TabEventHandler>();

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (msg) => {
        const event = msg.data as TabEvent;
        if (!event || event.tabId === TAB_ID) return; // ignore our own
        for (const h of handlers) {
          try {
            h(event);
          } catch {
            // handler errors shouldn't break other handlers
          }
        }
      };
    } catch {
      return null;
    }
  }
  return channel;
}

/** Announce that this tab just saved a project. Other tabs should refresh. */
export function broadcastProjectSaved(projectId: string): void {
  getChannel()?.postMessage({
    kind: "project_saved",
    projectId,
    tabId: TAB_ID,
  } satisfies TabEvent);
}

export function broadcastProjectOpened(projectId: string): void {
  getChannel()?.postMessage({
    kind: "project_opened",
    projectId,
    tabId: TAB_ID,
  } satisfies TabEvent);
}

export function broadcastProjectDeleted(projectId: string): void {
  getChannel()?.postMessage({
    kind: "project_deleted",
    projectId,
    tabId: TAB_ID,
  } satisfies TabEvent);
}

/** Subscribe to events from other tabs. Returns an unsubscribe function. */
export function subscribeTabEvents(handler: TabEventHandler): () => void {
  getChannel(); // ensure channel exists
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

/** Expose for tests. */
export const __TAB_ID__ = TAB_ID;
