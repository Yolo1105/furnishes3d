/**
 * GenerateCenterPanel — the center slot of the Generate tab.
 *
 * Shows the inspect viewer for the currently-active filmstrip row.
 * If that row is mid-generation, shows the progress bar instead.
 */

"use client";

import { useMemo } from "react";
import type { FilmRow } from "@/lib/studio/studio-types";
import { GenerateInspectViewer } from "./GenerateInspectViewer";
import { GenerateProgressBar } from "./GenerateProgressBar";

type Props = {
  filmRows: FilmRow[];
  activeKey: string;
  running: boolean;
  streamHint: string;
};

export function GenerateCenterPanel({
  filmRows,
  activeKey,
  running,
  streamHint,
}: Props) {
  const activeRow = useMemo(
    () => filmRows.find((r) => r.key === activeKey) ?? null,
    [filmRows, activeKey]
  );

  const imageReady = !!activeRow?.imageUrl;
  const glbReady = !!activeRow?.glbUrl;

  return (
    <div className="relative h-full w-full">
      <GenerateInspectViewer
        glbUrl={activeRow?.glbUrl ?? null}
        imageUrl={activeRow?.imageUrl ?? null}
      />

      {/* Progress overlay when a run is active */}
      {running && activeRow?.status === "generating" && (
        <div className="bg-card/95 border-border absolute inset-x-4 bottom-4 border p-3 shadow-sm">
          <GenerateProgressBar
            running={running}
            hint={streamHint}
            imageReady={imageReady}
            glbReady={glbReady}
          />
        </div>
      )}

      {/* Error overlay */}
      {activeRow?.status === "error" && activeRow.error && (
        <div className="border-destructive/40 bg-destructive/10 text-destructive font-body absolute inset-x-4 bottom-4 border px-3 py-2 text-xs">
          {activeRow.error}
        </div>
      )}
    </div>
  );
}
