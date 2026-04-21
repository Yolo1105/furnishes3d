"use client";
// Bottom-center tour playback controls. Visible only while tourActive.
// Play/pause, scrub bar, skip, exit. Matches v2 cream aesthetic.

import { useStore } from "@/lib/store";
import { Play, Pause, SkipForward, X } from "lucide-react";

export function TourControls() {
  const active = useStore((s) => s.tourActive);
  const playing = useStore((s) => s.tourPlaying);
  const progress = useStore((s) => s.tourProgress);
  const duration = useStore((s) => s.tourDurationSec);
  const path = useStore((s) => s.tourPath);
  const schedule = useStore((s) => s.tourSchedule);
  const pauseTour = useStore((s) => s.pauseTour);
  const resumeTour = useStore((s) => s.resumeTour);
  const stopTour = useStore((s) => s.stopTour);
  const seekTour = useStore((s) => s.seekTour);

  if (!active) return null;

  const elapsed = Math.min(duration, progress * duration);
  const mm = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };
  const segCount = Math.max(1, path.length - 1);

  // Current waypoint label (if near one).
  const currentScaled = progress * segCount;
  const currentSchedEntry = schedule.find((s) => Math.abs(s.pathIdx - currentScaled) < 0.5);
  const statusLabel = currentSchedEntry?.label
    ? `At ${currentSchedEntry.label}`
    : (() => {
        const nextSched = schedule.find((s) => s.pathIdx > currentScaled);
        return nextSched?.label ? `→ ${nextSched.label}` : "Touring";
      })();

  const skipNext = () => {
    if (path.length < 2) return;
    // Prefer skipping to next scheduled waypoint if we have a schedule.
    if (schedule.length > 0) {
      const nextSched = schedule.find((s) => s.pathIdx > currentScaled + 0.01);
      if (nextSched) {
        seekTour(nextSched.pathIdx / segCount);
        return;
      }
    }
    const nextSeg = Math.min(segCount, Math.floor(currentScaled) + 1);
    seekTour(nextSeg / segCount);
  };

  return (
    <div
      className="pointer-events-auto absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-xl border px-4 py-3 shadow-[0_10px_30px_-12px_rgba(92,74,58,0.3)]"
      style={{ background: "#FDF8F3", borderColor: "#E8DDD0", minWidth: 420 }}
    >
      <button
        onClick={() => (playing ? pauseTour() : resumeTour())}
        className="no-focus-ring flex h-9 w-9 items-center justify-center rounded-full"
        style={{ background: "#e7551a", color: "#FFFFFF" }}
        title={playing ? "Pause (space)" : "Play (space)"}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>

      <span className="text-[11px] font-mono" style={{ color: "#5C4A3A" }}>
        {mm(elapsed)} / {mm(duration)}
      </span>

      <div className="relative flex-1">
        <input
          type="range"
          min={0} max={1000} step={1}
          value={Math.round(progress * 1000)}
          onChange={(e) => seekTour(Number(e.target.value) / 1000)}
          className="no-focus-ring w-full"
          style={{ accentColor: "#e7551a" }}
        />
        {/* Waypoint tick marks (only when we have an authored schedule) */}
        {schedule.length > 0 && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-full">
            {schedule.map((s, i) => {
              const pct = (s.pathIdx / segCount) * 100;
              return (
                <div
                  key={i}
                  className="absolute"
                  style={{
                    left: `${pct}%`,
                    top: "50%",
                    transform: "translate(-50%, -50%)",
                    width: 2,
                    height: 8,
                    background: "#e7551a",
                    opacity: 0.6,
                    borderRadius: 1,
                  }}
                />
              );
            })}
          </div>
        )}
        <div
          className="pointer-events-none absolute inset-x-0"
          style={{ top: -14, textAlign: "center", fontSize: 10, color: "#ADA093" }}
        >
          {statusLabel}
        </div>
      </div>

      <button
        onClick={skipNext}
        className="no-focus-ring flex h-8 w-8 items-center justify-center rounded-md"
        style={{ color: "#5C4A3A" }}
        title="Skip to next waypoint (→)"
      >
        <SkipForward className="h-4 w-4" />
      </button>
      <div className="h-6 w-px" style={{ background: "#E8DDD0" }} />
      <button
        onClick={stopTour}
        className="no-focus-ring flex h-8 w-8 items-center justify-center rounded-md"
        style={{ color: "#5C4A3A" }}
        title="Exit tour (Esc)"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
