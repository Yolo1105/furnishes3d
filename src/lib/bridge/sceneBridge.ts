"use client";

/**
 * Scene bridge — imperative one-shot transfer between the main interior-studio
 * store (`useStore`) and Room Director's scene store (`useDirectorSceneStore`).
 *
 * Design rule: these stores NEVER auto-sync. Each bridge call is a one-shot
 * snapshot copy, triggered by an explicit user action (button click).
 * This prevents the entire class of reactive-sync bugs and makes the data
 * flow legible ("this copy happened when I clicked this button").
 *
 * Two directions:
 *   openInStudio()         — main store   → director store (via studioToAssembledScene)
 *   saveBackToViewer()     — director store → main store   (via assembledSceneToStudio)
 *
 * Both use the adapter functions proven in Phase 1 with 26 round-trip tests.
 */

import { useStore } from "@/lib/store";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import {
  studioToAssembledScene,
  assembledSceneToStudio,
} from "@/lib/director/adapter";
import type { AssembledScene as StudioAssembledScene } from "@/lib/director/schema";
import type { AssembledScene as DirectorAssembledScene } from "@/lib/director/rd-native-schema";

/**
 * Transfer current main-store scene into the director store.
 *
 * Returns true if a scene was transferred, false if the main store has
 * nothing to transfer (empty furniture + no roomMeta).
 */
export function openInStudio(): boolean {
  const s = useStore.getState();

  // Guard: nothing to transfer
  if (s.furniture.length === 0 && !s.roomMeta) {
    return false;
  }

  // Our adapter builds a Zod-typed AssembledScene from studio state.
  const studioScene: StudioAssembledScene = studioToAssembledScene({
    furniture: s.furniture,
    roomMeta: s.roomMeta ?? {
      width: 4, depth: 4, height: 2.7,
      minX: -2, maxX: 2, minZ: -2, maxZ: 2, minY: 0, maxY: 2.7,
    },
    walls: s.userWalls,
    openings: s.openings,
  });

  // Director store wants the RD-native plain-TS shape. They're field-for-field
  // identical for the fields both schemas care about, but the TypeScript
  // types are nominal-different. We assert through unknown: runtime shape is
  // guaranteed correct because of the adapter's 26 round-trip tests.
  const directorScene = studioScene as unknown as DirectorAssembledScene;

  useDirectorSceneStore.getState().replaceScene(directorScene);

  // Telemetry — fire-and-forget
  import("@/lib/telemetry").then(({ track }) => {
    track({ name: "bridge_open_studio", props: { item_count: s.furniture.length } });
  });

  return true;
}

/**
 * Transfer current director-store scene into the main store.
 *
 * Sets sceneSource="room-director" so the viewer renders <GeneratedApartment>
 * and FurnitureMeshes draws visible colored boxes / (future) real GLBs.
 *
 * Returns true if a scene was transferred, false if the director store is
 * empty.
 */
export function saveBackToViewer(): boolean {
  const directorScene = useDirectorSceneStore.getState().scene;
  if (!directorScene) return false;

  // Cross-cast — same reason as openInStudio
  const studioScene = directorScene as unknown as StudioAssembledScene;
  const studio = assembledSceneToStudio(studioScene);

  const s = useStore.getState();
  s.pushSnapshot(); // so the user can undo this import

  s.setFurniture(studio.furniture);
  s.setRoomMeta(studio.roomMeta);
  s.setUserWalls(studio.walls);
  s.setOpenings(studio.openings);
  s.setSceneSource("room-director");

  // Telemetry
  import("@/lib/telemetry").then(({ track }) => {
    track({ name: "bridge_save_to_viewer", props: { item_count: studio.furniture.length } });
  });

  return true;
}
