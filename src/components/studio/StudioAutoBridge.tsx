"use client";

/**
 * AutoBridge — resolves the biggest UX gap from the 3-store architecture:
 * when a user navigates to Studio expecting to see "their" scene, they get
 * whatever Studio had last (usually empty).
 *
 * This component runs on Studio mount and does:
 *   1. If director store is empty AND main store has furniture → auto-copy
 *      Viewer scene into Studio. Toast informs the user what happened.
 *   2. If director store already has content → do nothing (user's Studio
 *      work preserved; explicit bridge buttons still available).
 *
 * Explicit bridge buttons in TopNav still work — this is purely an
 * assistive default for the navigation case users hit most often.
 *
 * The symmetric "auto-save Studio back to Viewer on navigation out" is
 * intentionally NOT done — it would overwrite Viewer work silently, which
 * is worse than the current gap. Leaving "← Save to viewer" as explicit.
 */

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { openInStudio } from "@/lib/bridge/sceneBridge";

export function StudioAutoBridge() {
  // Read once on mount — don't re-run on every render
  const hasRun = useRef(false);

  useEffect(() => {
    if (hasRun.current) return;
    hasRun.current = true;

    // Defer one tick so stores are hydrated
    const id = setTimeout(() => {
      const mainState = useStore.getState();
      const directorState = useDirectorSceneStore.getState();

      const directorEmpty = !directorState.scene || directorState.pieces.size === 0;
      const mainHasScene =
        mainState.furniture.length > 0 || mainState.roomMeta !== null;

      if (directorEmpty && mainHasScene) {
        const copied = openInStudio();
        if (copied) {
          toast.info("Scene from Viewer loaded into Studio", {
            description: "Use '← Save to viewer' to send changes back",
            duration: 4000,
          });
        }
      }
    }, 50);

    return () => clearTimeout(id);
  }, []);

  return null;
}
