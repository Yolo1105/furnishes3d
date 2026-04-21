/**
 * GenerateProgressBar — 4-stage linear progress for single-piece flow.
 *
 * Stages: expanding → image_ready → meshing → done
 * Visualized as a horizontal bar with numbered pills + the current hint.
 */

"use client";

import { cn } from "@/lib/utils/cn";

const STAGES: Array<{
  key: "expanding" | "image_ready" | "meshing" | "done";
  label: string;
}> = [
  { key: "expanding", label: "Understanding" },
  { key: "image_ready", label: "2D image" },
  { key: "meshing", label: "3D mesh" },
  { key: "done", label: "Ready" },
];

type Props = {
  running: boolean;
  hint: string;
  // Derive from the most recent filmrow's state
  imageReady: boolean;
  glbReady: boolean;
};

export function GenerateProgressBar({
  running,
  hint,
  imageReady,
  glbReady,
}: Props) {
  let currentIdx = 0;
  if (running && !imageReady) currentIdx = 0;
  else if (imageReady && !glbReady) currentIdx = 2;
  else if (glbReady) currentIdx = 3;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1.5">
        {STAGES.map((s, i) => {
          const active = i === currentIdx && running;
          const complete = i < currentIdx || (i === currentIdx && !running && glbReady);
          return (
            <div key={s.key} className="flex items-center gap-1.5 flex-1">
              <span
                aria-hidden
                className={cn(
                  "h-1 flex-1 transition-colors",
                  complete ? "bg-accent" : active ? "bg-accent/50" : "bg-border"
                )}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between">
        <span className="font-ui text-foreground text-[11px] font-medium">
          {STAGES[Math.min(currentIdx, STAGES.length - 1)]?.label ?? "—"}
        </span>
        {hint && (
          <span className="font-body text-muted-foreground text-[10px] italic truncate ml-2">
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}
