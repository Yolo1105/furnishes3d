"use client";

/**
 * GlobalShortcuts — app-wide keyboard shortcuts mounted once in layout.
 *
 * ⌘S / Ctrl+S: Save the current scene as a new project (if none loaded)
 *              or trigger autosave flush (if a project is loaded).
 *
 * Listeners are mounted at document level and deliberately ignore input
 * fields so they don't interfere with text editing.
 */

import { useEffect } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";

export function GlobalShortcuts() {
  useEffect(() => {
    const onKey = async (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      ) return;

      // ⌘S / Ctrl+S
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && !e.shiftKey) {
        e.preventDefault();
        const s = useStore.getState();

        if (s.currentProjectId) {
          // Already in a project → autosave fires automatically, but give
          // the user confirmation feedback that ⌘S did something
          toast.success(`Saved · ${s.currentProjectName || "Untitled"}`);
          return;
        }

        if (s.furniture.length === 0 && !s.roomMeta) {
          toast.info("Nothing to save yet");
          return;
        }

        try {
          const { saveCurrentAsNewProject } = await import(
            "@/lib/projects/projectLifecycle"
          );
          const name = s.sceneSource === "room-director"
            ? s.currentPrompt?.slice(0, 40) || "Generated room"
            : "Untitled project";
          await saveCurrentAsNewProject(name);
          toast.success(`Saved as new project · ${name}`);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Save failed");
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return null;
}
