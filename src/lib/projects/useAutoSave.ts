"use client";

import { useEffect, useRef } from "react";
import { useStore } from "@/lib/store";
import {
  stripRuntimeFields,
  saveProject as saveToIDB,
  PROJECT_SCHEMA_VERSION,
  type Project,
} from "./projectStore";
import { setSaveState } from "./saveState";
import { log } from "@/lib/debug";
import { AUTOSAVE_DEBOUNCE_MS } from "@/lib/constants";

/**
 * Build a Project snapshot from the current store state.
 * Includes the turn-6 fields: sceneSource, roomMeta, userWalls, originalScene.
 */
function buildProjectSnapshot(s: ReturnType<typeof useStore.getState>): Project | null {
  if (!s.currentProjectId) return null;

  // Preserve any originalScene that was stashed when the project was first
  // created (either on initial save of a generated scene or on explicit
  // "freeze as generated" action). We don't ever overwrite it here.
  // To read it, we'd need to load from IDB — but we instead keep it in
  // store via a dedicated slot. For now: originalScene is populated ONCE
  // at project creation time and preserved by the save path in generator.
  //
  // This implementation: autosave doesn't touch originalScene. The
  // generator's "save this as a project" action does the initial freeze.

  return {
    id: s.currentProjectId,
    name: s.currentProjectName || "Untitled",
    apartmentId: "apartamento",
    schemaVersion: PROJECT_SCHEMA_VERSION,
    createdAt: s.currentProjectCreatedAt || Date.now(),
    updatedAt: Date.now(),
    itemCount: s.furniture.length,
    furniture: stripRuntimeFields(s.furniture),
    openings: s.openings,
    customWaypoints: s.customWaypoints,
    sceneSource: s.sceneSource,
    roomMeta: s.roomMeta,
    userWalls: s.userWalls,
    // originalScene stays what the creator set it to. We'd need to preserve
    // it across autosaves; simplest path is to store it ambient and never
    // overwrite. We set it to undefined here and the saver path does a
    // merge-in if an existing project has originalScene populated. This
    // keeps autosave stateless.
    originalScene: undefined,
  };
}

export function useAutoSave() {
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSigRef = useRef<string>("");

  useEffect(() => {
    const unsubscribe = useStore.subscribe((state, prev) => {
      if (
        state.furniture === prev.furniture &&
        state.openings === prev.openings &&
        state.customWaypoints === prev.customWaypoints &&
        state.userWalls === prev.userWalls &&
        state.roomMeta === prev.roomMeta &&
        state.currentProjectId === prev.currentProjectId
      ) return;
      if (!state.currentProjectId) return;

      setSaveState("dirty");

      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(async () => {
        const s = useStore.getState();
        const project = buildProjectSnapshot(s);
        if (!project) return;

        const sig = JSON.stringify({
          n: project.itemCount,
          src: project.sceneSource,
          f: project.furniture.map((f) => [f.id, f.x, f.z, f.rotation, f.visible]),
        });
        if (sig === lastSigRef.current) {
          setSaveState("saved");
          return;
        }
        lastSigRef.current = sig;
        setSaveState("saving");
        try {
          await saveToIDB(project);
          setSaveState("saved");
        } catch (err) {
          log.error("[AutoSave]", err);
          setSaveState("error");
        }
      }, AUTOSAVE_DEBOUNCE_MS);
    });

    const flush = () => {
      const s = useStore.getState();
      const project = buildProjectSnapshot(s);
      if (!project) return;
      saveToIDB(project).catch(() => {});
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      if (pending.current) clearTimeout(pending.current);
    };
  }, []);
}
