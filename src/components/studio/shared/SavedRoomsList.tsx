/**
 * SavedRoomsList — unified project list (Phase 2.5).
 *
 * Reads from super-studio's IDB project store (shared with viewer/generate/planner/budget).
 * Filters to projects with sceneSource === "room-director" — i.e. scenes that
 * came from a generation pipeline. This matches the Studio's intent ("saved
 * rooms I generated") without polluting the list with viewer-native projects.
 *
 * Clicking a saved room calls `onResume(id)` which the parent should handle
 * by loading the project into the store. For the Studio specifically, the
 * typical flow is: load → bridge to director store → navigate to /studio.
 */

"use client";

import { useEffect, useState, useCallback } from "react";
import { StudioSectionLabel } from "@/components/studio-ui";
import { listProjects, type ProjectSummary } from "@/lib/projects/projectStore";

type Props = {
  onResume?: (projectId: string) => void;
};

export function SavedRoomsList({ onResume }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const all = await listProjects();
      // Filter to generated scenes only — that's what "Saved rooms" means in Studio context.
      // Viewer-native projects are seen in the viewer's own project list elsewhere.
      const generated = all.filter((p) => p.sceneSource === "room-director");
      setProjects(generated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await load();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  if (error) {
    return (
      <div className="space-y-2">
        <StudioSectionLabel>Saved rooms</StudioSectionLabel>
        <p className="font-body text-destructive text-[11px]">{error}</p>
      </div>
    );
  }

  if (projects === null) {
    return (
      <div className="space-y-2">
        <StudioSectionLabel>Saved rooms</StudioSectionLabel>
        <p className="font-body text-muted-foreground text-[11px] italic">
          Loading…
        </p>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="space-y-2">
        <StudioSectionLabel>Saved rooms</StudioSectionLabel>
        <p className="font-body text-muted-foreground text-[11px] italic">
          Nothing saved yet. Generate a room and click Save.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <StudioSectionLabel meta={`${projects.length}`}>
        Saved rooms
      </StudioSectionLabel>

      <ul className="flex flex-col gap-0.5">
        {projects.slice(0, 6).map((p) => (
          <li key={p.id}>
            <button
              onClick={() => onResume?.(p.id)}
              className="hover:bg-muted text-muted-foreground hover:text-foreground group flex w-full flex-col items-start gap-0.5 px-2 py-1.5 text-left transition-colors"
            >
              <span className="font-ui text-foreground truncate text-xs font-medium">
                {p.name || "Untitled"}
              </span>
              <span className="font-body text-muted-foreground text-[10px]">
                {p.itemCount} piece{p.itemCount === 1 ? "" : "s"} ·{" "}
                {new Date(p.updatedAt).toLocaleDateString()}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
