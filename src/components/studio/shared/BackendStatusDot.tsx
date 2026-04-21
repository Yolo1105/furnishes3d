"use client";

/**
 * BackendStatusDot — tiny indicator in the header showing whether the Python
 * backend is reachable. Colored dot + tooltip. Polls /api/benchmarks as a
 * reachability probe (cheap, always exists, hits the backend).
 *
 * Green  — backend reachable, v2 available
 * Amber  — backend reachable but something degraded (Python running but missing API key, etc.)
 * Red    — backend unreachable or erroring
 */

import { useEffect, useState } from "react";

type Status = "checking" | "ok" | "degraded" | "down";

export function BackendStatusDot() {
  const [status, setStatus] = useState<Status>("checking");
  const [detail, setDetail] = useState<string>("Checking backend…");

  useEffect(() => {
    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    async function probe() {
      try {
        const res = await fetch("/api/director/benchmarks", {
          signal: AbortSignal.timeout(5_000),
        });
        if (cancelled) return;
        if (res.status === 503) {
          setStatus("down");
          setDetail(
            "Backend not reachable. The Python service isn't running on port 8000 — see README."
          );
        } else if (res.ok) {
          setStatus("ok");
          setDetail("Backend reachable — all good.");
        } else {
          setStatus("degraded");
          setDetail(`Backend returned ${res.status}.`);
        }
      } catch (err) {
        if (cancelled) return;
        setStatus("down");
        setDetail(
          err instanceof Error
            ? `Backend unreachable: ${err.message}`
            : "Backend unreachable"
        );
      }
      if (!cancelled) timerId = setTimeout(probe, 30_000);
    }

    probe();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  const color =
    status === "ok"
      ? "bg-emerald-500"
      : status === "degraded"
        ? "bg-amber-500"
        : status === "down"
          ? "bg-red-500"
          : "bg-muted-foreground";

  const label =
    status === "ok"
      ? "Online"
      : status === "degraded"
        ? "Degraded"
        : status === "down"
          ? "Offline"
          : "Checking";

  return (
    <div
      className="flex items-center gap-1.5"
      title={detail}
      aria-label={`Backend status: ${label}. ${detail}`}
    >
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full ${color}`}
        aria-hidden
      />
      <span className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
        {label}
      </span>
    </div>
  );
}
