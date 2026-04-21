"use client";

/**
 * Project lifecycle actions — create, freeze-as-original, reset-to-original.
 *
 * Used by the Generate page's "Save this as a project" button and the viewer's
 * "Reset to original" button for generated scenes.
 */

import { useStore } from "@/lib/store";
import {
  createProject,
  loadProject,
  saveProject,
  stripRuntimeFields,
  PROJECT_SCHEMA_VERSION,
  type Project,
} from "./projectStore";
import { toast } from "sonner";

/** Save the current scene state as a NEW project. If the current sceneSource
 *  is "room-director", freeze the current state as originalScene so users can
 *  always get back to it. */
export async function saveCurrentAsNewProject(name: string): Promise<string> {
  const s = useStore.getState();
  const sceneSource = s.sceneSource;
  const project: Project = createProject(name, "apartamento", sceneSource);

  project.furniture = stripRuntimeFields(s.furniture);
  project.openings = s.openings;
  project.customWaypoints = s.customWaypoints;
  project.roomMeta = s.roomMeta;
  project.userWalls = s.userWalls;
  project.itemCount = project.furniture.length;

  // Freeze the current scene as originalScene for generated projects.
  // If the scene was generated, this preserves the AI's original output
  // so the user can always "reset to original" after editing.
  if (sceneSource === "room-director" && s.roomMeta) {
    project.originalScene = {
      furniture: [...project.furniture],
      openings: [...project.openings],
      roomMeta: { ...s.roomMeta },
      userWalls: [...project.userWalls!],
      createdAt: Date.now(),
    };
  }

  await saveProject(project);

  // Broadcast to other tabs so they can refresh their project lists
  const { broadcastProjectSaved } = await import("@/lib/projects/tabCoordination");
  broadcastProjectSaved(project.id);

  // Telemetry
  const { track } = await import("@/lib/telemetry");
  track({
    name: "scene_saved",
    props: {
      project_id: project.id,
      source: sceneSource,
      item_count: project.itemCount,
    },
  });

  // Set as current project so autosave picks it up
  s.setCurrentProject(project.id, project.name, project.createdAt);
  return project.id;
}

/** Reset the current scene back to its originalScene (generated baseline).
 *  Only available for projects where sceneSource === "room-director" AND
 *  originalScene is populated. */
export async function resetToOriginalScene(): Promise<boolean> {
  const s = useStore.getState();
  if (!s.currentProjectId) {
    toast.error("No project loaded");
    return false;
  }

  const project = await loadProject(s.currentProjectId);
  if (!project || !project.originalScene) {
    toast.error("No original scene saved for this project");
    return false;
  }

  s.pushSnapshot(); // so undo works

  // Restore from originalScene. We reconstruct FurnitureItem[] from
  // StoredFurniture by filling in runtime fields as defaults (wrapperGroup
  // stays undefined; will be re-attached when scene remounts).
  const restored = project.originalScene.furniture.map((f) => ({
    id: f.id,
    label: f.label,
    shape: f.shape,
    color: f.color,
    x: f.x, y: f.y, z: f.z,
    width: f.width, depth: f.depth, height: f.height,
    rotation: f.rotation,
    visible: f.visible,
    isHidden: f.isHidden,
    nodeNames: f.nodeNames,
    catalogAssetId: f.catalogAssetId,
    roomId: f.roomId,
    meta: f.meta,
  }));

  s.setFurniture(restored);
  s.setOpenings(project.originalScene.openings);
  s.setUserWalls(project.originalScene.userWalls);
  s.setRoomMeta(project.originalScene.roomMeta);
  s.setSceneSource("room-director");
  toast.success("Restored to original generated scene");
  return true;
}

/** Load a project from IDB into the store. Handles sceneSource correctly
 *  so the viewer knows whether to load /apartamento.glb or render walls. */
export async function loadProjectIntoStore(projectId: string): Promise<boolean> {
  const project = await loadProject(projectId);
  if (!project) {
    toast.error("Project not found");
    return false;
  }

  const s = useStore.getState();

  // Rebuild FurnitureItem[] from StoredFurniture[]
  const furniture = project.furniture.map((f) => ({
    id: f.id,
    label: f.label,
    shape: f.shape,
    color: f.color,
    x: f.x, y: f.y, z: f.z,
    width: f.width, depth: f.depth, height: f.height,
    rotation: f.rotation,
    visible: f.visible,
    isHidden: f.isHidden,
    nodeNames: f.nodeNames,
    catalogAssetId: f.catalogAssetId,
    roomId: f.roomId,
    meta: f.meta,
  }));

  s.setFurniture(furniture);
  s.setOpenings(project.openings);
  if (project.userWalls) s.setUserWalls(project.userWalls);
  if (project.roomMeta) s.setRoomMeta(project.roomMeta);

  const source = project.sceneSource ?? "viewer";
  s.setSceneSource(source);

  s.setCurrentProject(project.id, project.name, project.createdAt);
  return true;
}
