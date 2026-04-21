/**
 * SparkBars — tiny inline histogram component.
 *
 * Renders a horizontal row of bars sized by bucket counts. No axes,
 * no labels — it's a visual hint meant to sit next to numeric stats
 * (like "beds: 116 · $50–$4,909"). Each bar's height is proportional
 * to its count / max_count.
 *
 * Hovering a bar shows a tooltip with the price range and count.
 */

"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils/cn";

type Props = {
  bin_edges: number[];  // length = counts.length + 1
  counts: number[];
  height?: number;      // px, default 24
  width?: number;       // px, default 80
  className?: string;
  /** Color variant: "accent" (orange) or "muted" (subtle grey). */
  color?: "accent" | "muted";
};

export function SparkBars({
  bin_edges,
  counts,
  height = 24,
  width = 80,
  className,
  color = "accent",
}: Props) {
  const bars = useMemo(() => {
    if (counts.length === 0 || bin_edges.length < 2) return [];
    const maxCount = Math.max(1, ...counts);
    const barWidth = width / counts.length;
    const gap = Math.max(1, barWidth * 0.15);
    return counts.map((count, i) => {
      const barHeight = (count / maxCount) * height;
      return {
        x: i * barWidth + gap / 2,
        y: height - barHeight,
        w: barWidth - gap,
        h: barHeight,
        count,
        low: bin_edges[i],
        high: bin_edges[i + 1],
      };
    });
  }, [bin_edges, counts, height, width]);

  if (bars.length === 0) {
    return (
      <div
        style={{ width, height }}
        className="bg-muted/40 inline-block"
        aria-hidden
      />
    );
  }

  const fillClass =
    color === "accent"
      ? "fill-accent/70 hover:fill-accent"
      : "fill-muted-foreground/40 hover:fill-muted-foreground/80";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("inline-block align-middle", className)}
      aria-label="Price distribution"
    >
      {bars.map((bar, i) => (
        <rect
          key={i}
          x={bar.x}
          y={bar.y}
          width={bar.w}
          height={bar.h}
          className={cn("transition-colors", fillClass)}
        >
          <title>
            ${bar.low}–${bar.high}: {bar.count} items
          </title>
        </rect>
      ))}
    </svg>
  );
}
