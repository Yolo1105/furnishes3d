"use client";

/**
 * AnalyticsDashboard — a drawer showing what the user has done in the app.
 *
 * Reads from the telemetry IDB store + subscribes to live events, so new
 * actions appear in the list as they happen.
 *
 * Default UI: slide-in drawer from the right, toggled by the `?` keyboard
 * shortcut. Shows:
 *   - Event count summary (group by event name, sorted by frequency)
 *   - A simple bar chart of top events
 *   - Recent event list (last 50), newest first
 *   - "Clear log" button to wipe persisted events
 *
 * Designed to be self-contained. No dependencies beyond React + telemetry.ts.
 */

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { X, Activity, Trash2 } from "lucide-react";
import {
  getPersistedEvents,
  clearPersistedEvents,
  subscribeEvents,
  type PersistedEvent,
} from "@/lib/telemetry";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function AnalyticsDashboard({ open, onClose }: Props) {
  const [events, setEvents] = useState<PersistedEvent[]>([]);
  const [loading, setLoading] = useState(true);

  // Load on open
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    (async () => {
      const all = await getPersistedEvents();
      setEvents(all);
      setLoading(false);
    })();
  }, [open]);

  // Live subscription — prepend new events to the list
  useEffect(() => {
    if (!open) return;
    const unsub = subscribeEvents((event) => {
      setEvents((prev) => [event, ...prev].slice(0, 500));
    });
    return unsub;
  }, [open]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  const handleClear = useCallback(async () => {
    if (!confirm("Clear the event log? This can't be undone.")) return;
    await clearPersistedEvents();
    setEvents([]);
  }, []);

  const grouped = useMemo(() => groupByName(events), [events]);
  const total = events.length;

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Analytics dashboard"
      style={{
        position: "fixed",
        top: 40,
        right: 0,
        bottom: 0,
        width: 380,
        background: "#FDF8F3",
        borderLeft: "1px solid #E8DDD0",
        boxShadow: "-2px 0 10px rgba(61,47,34,0.08)",
        zIndex: 800,
        display: "flex",
        flexDirection: "column",
        color: "#5C4A3A",
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b"
        style={{ borderColor: "#E8DDD0", padding: "10px 16px" }}
      >
        <div className="flex items-center gap-2">
          <Activity size={14} style={{ color: "#C4915A" }} />
          <span style={{ fontSize: 13, fontWeight: 600 }}>Analytics</span>
          <span style={{ fontSize: 10, color: "#ADA093", marginLeft: 4 }}>
            {total} event{total === 1 ? "" : "s"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear events"
            disabled={total === 0}
            style={{
              background: "transparent",
              border: "1px solid #E8DDD0",
              borderRadius: 4,
              padding: "2px 6px",
              cursor: total > 0 ? "pointer" : "not-allowed",
              color: total > 0 ? "#5C4A3A" : "#D6C8B8",
              fontSize: 10,
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Trash2 size={11} />
            Clear
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "#ADA093",
              padding: 2,
            }}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto" style={{ padding: "12px 16px" }}>
        {loading ? (
          <div style={{ fontSize: 11, color: "#ADA093" }}>Loading…</div>
        ) : events.length === 0 ? (
          <EmptyHint />
        ) : (
          <>
            <UsageChart grouped={grouped} total={total} />
            <EventList events={events.slice(0, 50)} />
          </>
        )}
      </div>

      {/* Footer */}
      <div
        className="border-t"
        style={{
          borderColor: "#E8DDD0",
          padding: "8px 16px",
          fontSize: 10,
          color: "#ADA093",
        }}
      >
        Press <kbd style={{ fontFamily: "ui-monospace, monospace" }}>?</kbd> to toggle ·{" "}
        <kbd style={{ fontFamily: "ui-monospace, monospace" }}>Esc</kbd> to close
      </div>
    </div>
  );
}

function EmptyHint() {
  return (
    <div
      style={{
        padding: "24px 0",
        textAlign: "center",
      }}
    >
      <Activity
        size={24}
        style={{ color: "#D6C8B8", marginBottom: 10, display: "inline-block" }}
      />
      <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 4 }}>
        No events yet
      </div>
      <div style={{ fontSize: 11, color: "#ADA093", lineHeight: 1.5 }}>
        Events appear here as you use the app — saving projects, switching
        routes, applying fixes, etc.
      </div>
    </div>
  );
}

function UsageChart({
  grouped,
  total,
}: {
  grouped: Array<{ name: string; count: number }>;
  total: number;
}) {
  if (grouped.length === 0) return null;
  const top = grouped.slice(0, 8);
  const maxCount = Math.max(...top.map((g) => g.count));

  return (
    <div style={{ marginBottom: 18 }}>
      <div
        style={{
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "#ADA093",
          marginBottom: 8,
        }}
      >
        Top events
      </div>
      <div className="flex flex-col gap-1.5">
        {top.map((g) => {
          const pct = (g.count / maxCount) * 100;
          return (
            <div key={g.name}>
              <div
                className="flex items-center justify-between"
                style={{ fontSize: 11, marginBottom: 2 }}
              >
                <span style={{ color: "#5C4A3A" }}>{g.name}</span>
                <span style={{ color: "#ADA093", fontVariantNumeric: "tabular-nums" }}>
                  {g.count}
                </span>
              </div>
              <div
                style={{
                  height: 4,
                  background: "#F5ECE2",
                  borderRadius: 2,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${pct}%`,
                    background: "#C4915A",
                    transition: "width 120ms",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EventList({ events }: { events: PersistedEvent[] }) {
  return (
    <div>
      <div
        style={{
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "#ADA093",
          marginBottom: 8,
        }}
      >
        Recent
      </div>
      <div className="flex flex-col gap-0.5">
        {events.map((e) => (
          <EventRow key={e.id} event={e} />
        ))}
      </div>
    </div>
  );
}

function EventRow({ event }: { event: PersistedEvent }) {
  const time = formatTime(event.timestamp);
  const propsText = Object.entries(event.props)
    .slice(0, 3)
    .map(([k, v]) => `${k}=${stringify(v)}`)
    .join(" ");

  return (
    <div
      style={{
        padding: "5px 6px",
        fontSize: 10,
        borderRadius: 3,
        background: "white",
        border: "1px solid #F5ECE2",
      }}
    >
      <div className="flex items-center justify-between">
        <span style={{ color: "#5C4A3A", fontWeight: 500 }}>{event.name}</span>
        <span
          style={{
            color: "#ADA093",
            fontFamily: "ui-monospace, monospace",
          }}
        >
          {time}
        </span>
      </div>
      {propsText && (
        <div
          style={{
            color: "#8A7461",
            fontFamily: "ui-monospace, monospace",
            marginTop: 2,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {propsText}
        </div>
      )}
    </div>
  );
}

// ─── helpers ─────────────────────────────────────────────────────────

function groupByName(events: PersistedEvent[]) {
  const map = new Map<string, number>();
  for (const e of events) {
    map.set(e.name, (map.get(e.name) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

function formatTime(ts: number): string {
  const secondsAgo = Math.floor((Date.now() - ts) / 1000);
  if (secondsAgo < 60) return `${secondsAgo}s ago`;
  if (secondsAgo < 3600) return `${Math.floor(secondsAgo / 60)}m ago`;
  if (secondsAgo < 86400) return `${Math.floor(secondsAgo / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function stringify(v: unknown): string {
  if (typeof v === "string") return v.length > 20 ? `${v.slice(0, 17)}…` : v;
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  if (v === null || v === undefined) return "null";
  return "…";
}
