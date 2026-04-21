"use client";

// Planner-local keyboard shortcuts. Scoped to the planner page only
// (mounted by PlannerShell). Does NOT touch the main viewer's
// KeyboardShortcuts component or its handlers.
//
// Conventions:
//   G          → generate arrangements (same as clicking Generate)
//   Enter      → apply the currently-selected candidate
//   ←  / →     → prev/next candidate
//   E          → export current project
//   S          → share link (copies URL)
//
// Inputs/textareas get a free pass so typing in the Library search or
// Requirements form doesn't fire shortcuts.

import { useEffect } from "react";
import { toast } from "sonner";
import { usePlannerStore } from "@/lib/store/planner-store";
import {
  generateArrangements,
  applyCandidateAnimated,
} from "@/lib/ai-planner/generateArrangements";
import {
  exportCurrentProject,
  shareCurrentProject,
} from "@/lib/planner-export";

function isTypingTarget(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (t.isContentEditable) return true;
  return false;
}

export function usePlannerShortcuts() {
  useEffect(() => {
    const handler = async (e: KeyboardEvent) => {
      if (isTypingTarget(e)) return;
      // Don't fight with the browser's own shortcuts (Cmd/Ctrl + key).
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const planner = usePlannerStore.getState();

      switch (e.key) {
        case "g":
        case "G": {
          if (planner.status === "generating") return;
          e.preventDefault();
          const res = await generateArrangements();
          if (!res.ok && res.error) toast.error(res.error);
          else if (res.ok) toast.success("Generated arrangements");
          return;
        }
        case "Enter": {
          const sel = planner.candidates.find(
            (c) => c.id === planner.selectedCandidateId,
          );
          if (!sel) return;
          e.preventDefault();
          applyCandidateAnimated(sel, 700);
          toast.success(`Applied: ${sel.name}`);
          return;
        }
        case "ArrowLeft": {
          if (planner.candidates.length < 2) return;
          const idx = planner.candidates.findIndex(
            (c) => c.id === planner.selectedCandidateId,
          );
          if (idx > 0) {
            e.preventDefault();
            planner.setSelectedCandidate(planner.candidates[idx - 1].id);
          }
          return;
        }
        case "ArrowRight": {
          if (planner.candidates.length < 2) return;
          const idx = planner.candidates.findIndex(
            (c) => c.id === planner.selectedCandidateId,
          );
          if (idx >= 0 && idx < planner.candidates.length - 1) {
            e.preventDefault();
            planner.setSelectedCandidate(planner.candidates[idx + 1].id);
          }
          return;
        }
        case "e":
        case "E": {
          e.preventDefault();
          const r = exportCurrentProject();
          if (!r.ok) toast.error(r.error ?? "Export failed");
          else toast.success(`Exported ${r.filename}`);
          return;
        }
        case "s":
        case "S": {
          e.preventDefault();
          const r = await shareCurrentProject();
          if (!r.ok) toast.error(r.error ?? "Share failed");
          else if (r.copied) toast.success("Link copied to clipboard");
          else if (r.url) toast.message(`Share link: ${r.url}`);
          return;
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
}
