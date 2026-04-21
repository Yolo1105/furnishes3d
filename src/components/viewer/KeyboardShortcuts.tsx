"use client";

import { useEffect } from "react";
import { useStore } from "@/lib/store";
import { toast } from "sonner";
import { nextRotation90 } from "@/lib/three/dragHelpers";

export function KeyboardShortcuts() {
  const store = useStore;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;

      const s = store.getState();

      // Fix #17: In walk mode, WASD is handled by WalkControls.
      // Don't let shortcuts fire for those keys.
      if (s.cameraMode === "walk") {
        if (e.key === "Escape") {
          e.preventDefault();
          if (document.pointerLockElement) document.exitPointerLock();
          s.setCameraMode("orbit");
          return;
        }
        return; // All other keys ignored in walk mode
      }

      const sel = s.selectedId;
      const item = sel ? s.furniture.find((f) => f.id === sel) : null;

      // Tour shortcuts
      if (s.tourActive) {
        if (e.key === " " || e.code === "Space") {
          e.preventDefault();
          s.tourPlaying ? s.pauseTour() : s.resumeTour();
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          const segCount = Math.max(1, s.tourPath.length - 1);
          const nextSeg = Math.min(segCount, Math.floor(s.tourProgress * segCount) + 1);
          s.seekTour(nextSeg / segCount);
          return;
        }
        if (e.key === "Escape") { e.preventDefault(); s.stopTour(); return; }
      }

      // Undo / Redo
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault(); s.undo(); toast.info("Undo"); return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault(); s.redo(); toast.info("Redo"); return;
      }

      if (!item) {
        if (e.key === "Escape") s.selectItem(null);
        return;
      }

      // Selection-scoped actions
      if (e.key === "Escape") { s.selectItem(null); return; }

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        s.removeFurniture(item.id);
        toast.success(`Deleted ${item.label}`);
        return;
      }

      if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        s.pushSnapshot();
        const next = nextRotation90(item.rotation);
        s.updateFurniture(item.id, { rotation: next });
        toast.success(`Rotated ${item.label} → ${next}°`);
        return;
      }

      if (e.key.toLowerCase() === "v") {
        e.preventDefault();
        s.pushSnapshot();
        s.updateFurniture(item.id, { visible: !item.visible });
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        s.duplicateFurniture(item.id);
        toast.success(`Duplicated ${item.label}`);
        return;
      }

      if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        s.setPreventCollision(!s.preventCollision);
        toast.info(`Collision prevention ${!s.preventCollision ? "ON" : "OFF"}`);
        return;
      }

      // Plan rotation
      if (e.key === "]") {
        e.preventDefault();
        if (e.shiftKey) {
          s.syncPlanRotationToCamera();
          toast.info("Plan synced to 3D view");
        } else {
          s.cyclePlanRotation(1);
        }
        return;
      }
      if (e.key === "[") {
        e.preventDefault();
        s.cyclePlanRotation(-1);
        return;
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [store]);

  return null;
}
