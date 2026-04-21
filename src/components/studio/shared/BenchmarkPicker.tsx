/**
 * BenchmarkPicker — load one of v2's 5 canonical reference layouts.
 *
 * Shown in the Generate tab as a quick-start option alongside the prompt
 * input. User picks a benchmark (small_studio, medium_bedroom, etc.), we
 * fetch its converted SceneGraph, and the parent's onLoadBenchmark handler
 * seeds the studio with that layout.
 *
 * Useful for demos, regression testing, and as a starting point that
 * users can then customize.
 */

"use client";

import { useCallback, useEffect, useState } from "react";
import { BookMarked, ChevronDown, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { friendlyError } from "@/lib/utils/friendly-error";

type Benchmark = {
  name: string;
  room_width_m: number;
  room_depth_m: number;
  piece_count: number;
  has_doors: boolean;
  has_windows: boolean;
};

type Props = {
  onLoadBenchmark: (sceneGraph: unknown) => void;
};

export function BenchmarkPicker({ onLoadBenchmark }: Props) {
  const [benchmarks, setBenchmarks] = useState<Benchmark[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch list on first open
  useEffect(() => {
    if (!open || benchmarks.length > 0) return;
    let cancelled = false;
    setLoading(true);
    fetch("/api/director/benchmarks")
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.available && Array.isArray(data.benchmarks)) {
          setBenchmarks(data.benchmarks);
        } else {
          setError(data.error ?? "No benchmarks available");
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load benchmarks");
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, benchmarks.length]);

  const handlePick = useCallback(
    async (name: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/benchmarks?name=${encodeURIComponent(name)}&scene_graph=1`
        );
        const data = (await res.json()) as {
          scene_graph?: unknown;
          error?: string;
        };
        if (!data.scene_graph) {
          setError(data.error ?? "Failed to load benchmark");
          return;
        }
        onLoadBenchmark(data.scene_graph);
        setOpen(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Fetch failed");
      } finally {
        setLoading(false);
      }
    },
    [onLoadBenchmark]
  );

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "font-ui border-border hover:border-accent hover:bg-accent/5 inline-flex items-center gap-1.5 border px-2 py-1 text-[10px] uppercase tracking-[0.08em] transition-colors",
          open && "border-accent bg-accent/5"
        )}
      >
        <BookMarked className="h-2.5 w-2.5" />
        Load benchmark
        <ChevronDown
          className={cn("h-2.5 w-2.5 transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <div className="border-border bg-card absolute top-full left-0 z-50 mt-1 flex w-64 flex-col border p-1 shadow-md">
          {loading && benchmarks.length === 0 && (
            <div className="flex items-center gap-1.5 px-2 py-1.5">
              <Loader2 className="text-muted-foreground h-3 w-3 animate-spin" />
              <span className="font-body text-muted-foreground text-[10px]">
                Loading…
              </span>
            </div>
          )}
          {error && (
            <p className="font-body text-destructive px-2 py-1 text-[10px] leading-snug">
              {friendlyError(error)}
            </p>
          )}
          {benchmarks.map((b) => (
            <button
              key={b.name}
              type="button"
              onClick={() => handlePick(b.name)}
              disabled={loading}
              className="hover:bg-muted group flex items-center justify-between px-2 py-1 text-left"
            >
              <div className="flex flex-col">
                <span className="font-body text-foreground text-[11px]">
                  {b.name.replace(/_/g, " ")}
                </span>
                <span className="font-body text-muted-foreground text-[9px]">
                  {b.room_width_m}×{b.room_depth_m}m · {b.piece_count} pieces
                </span>
              </div>
              <span className="font-ui text-muted-foreground group-hover:text-accent text-[9px] uppercase tracking-wider">
                load
              </span>
            </button>
          ))}
          {benchmarks.length === 0 && !loading && !error && (
            <p className="font-body text-muted-foreground px-2 py-1 text-[10px] italic">
              No benchmarks available
            </p>
          )}
        </div>
      )}
    </div>
  );
}
