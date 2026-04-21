import type { FurnitureItem } from "@/lib/store/types";
import type { StoredFurniture } from "@/lib/projects/projectStore";
import { loadCatalog, spawnFromCatalog } from "./catalogLoader";
import { log } from "@/lib/debug";

export async function mergeSavedProjectIntoScene(
  savedFurniture: StoredFurniture[],
  currentFurniture: readonly FurnitureItem[],
  apartmentRoot: any,
): Promise<{ merged: FurnitureItem[]; respawnedCount: number }> {
  const currentById = new Map(currentFurniture.map((f) => [f.id, f]));
  const merged: FurnitureItem[] = [...currentFurniture];
  let respawnedCount = 0;

  for (const saved of savedFurniture) {
    const current = currentById.get(saved.id);
    if (current) {
      // Apply saved position/rotation/visibility to existing item
      const idx = merged.findIndex((f) => f.id === saved.id);
      if (idx >= 0) {
        const updated = { ...merged[idx], x: saved.x, z: saved.z, rotation: saved.rotation, visible: saved.visible, isHidden: saved.isHidden };
        if (updated.wrapperGroup) {
          updated.wrapperGroup.position.set(updated.x, updated.y, updated.z);
          updated.wrapperGroup.rotation.y = (updated.rotation * Math.PI) / 180;
          updated.wrapperGroup.visible = updated.visible && !updated.isHidden;
        }
        merged[idx] = updated;
      }
    } else if (saved.catalogAssetId && apartmentRoot) {
      // Try to respawn catalog item
      try {
        const catalog = await loadCatalog();
        const entry = catalog.items.find((c) => c.id === saved.catalogAssetId);
        if (entry) {
          const spawned = spawnFromCatalog(entry, apartmentRoot, apartmentRoot, { x: saved.x, z: saved.z });
          if (spawned) {
            spawned.rotation = saved.rotation;
            spawned.visible = saved.visible;
            merged.push(spawned);
            respawnedCount++;
          }
        }
      } catch (e) {
        log.warn(`[ProjectMerge] Failed to respawn catalog item ${saved.catalogAssetId}`, e);
      }
    }
  }

  return { merged, respawnedCount };
}
