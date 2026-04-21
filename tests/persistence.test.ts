/**
 * Persistence tests — migration + originalScene preservation.
 */
import { describe, it, expect } from "vitest";
import { migrateProject, PROJECT_SCHEMA_VERSION } from "@/lib/projects/projectStore";
import type { Project } from "@/lib/projects/projectStore";

describe("project migration", () => {
  it("migrates 3.0.0 → 3.1.0 with defaults", () => {
    const legacy: Project = {
      id: "p1",
      name: "old",
      apartmentId: "apartamento",
      schemaVersion: "3.0.0",
      createdAt: 0,
      updatedAt: 0,
      itemCount: 0,
      furniture: [],
      openings: [],
      customWaypoints: [],
    };
    const migrated = migrateProject(legacy);
    expect(migrated.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(migrated.sceneSource).toBe("viewer");
    expect(migrated.userWalls).toEqual([]);
    expect(migrated.originalScene).toBeNull();
  });

  it("fills missing fields on a malformed 3.1.0 project", () => {
    const malformed = {
      id: "p2",
      name: "m",
      apartmentId: "apartamento",
      schemaVersion: "3.1.0",
      createdAt: 0,
      updatedAt: 0,
      itemCount: 0,
      furniture: [],
      openings: [],
      customWaypoints: [],
      // missing: sceneSource, userWalls, originalScene
    } as unknown as Project;
    const migrated = migrateProject(malformed);
    expect(migrated.sceneSource).toBe("viewer");
    expect(migrated.userWalls).toEqual([]);
    expect(migrated.originalScene).toBeNull();
  });

  it("leaves a complete 3.1.0 project alone", () => {
    const complete: Project = {
      id: "p3",
      name: "c",
      apartmentId: "apartamento",
      schemaVersion: "3.1.0",
      createdAt: 0,
      updatedAt: 0,
      itemCount: 1,
      furniture: [
        {
          id: "bed_1",
          label: "bed",
          shape: "bed",
          color: "#ccc",
          x: 0, y: 0, z: 0,
          width: 2, depth: 1.5, height: 0.5,
          rotation: 0,
          visible: true,
          nodeNames: [],
        },
      ],
      openings: [],
      customWaypoints: [],
      sceneSource: "room-director",
      userWalls: [],
      originalScene: null,
    };
    const migrated = migrateProject(complete);
    expect(migrated).toEqual(complete);
  });

  it("preserves sceneSource='room-director' through migration of incomplete 3.1.0", () => {
    const incompleteGenerated = {
      id: "p4",
      name: "g",
      apartmentId: "apartamento",
      schemaVersion: "3.1.0",
      createdAt: 0,
      updatedAt: 0,
      itemCount: 0,
      furniture: [],
      openings: [],
      customWaypoints: [],
      sceneSource: "room-director",
      // missing: userWalls, originalScene
    } as unknown as Project;
    const migrated = migrateProject(incompleteGenerated);
    expect(migrated.sceneSource).toBe("room-director");
    expect(migrated.userWalls).toEqual([]);
    expect(migrated.originalScene).toBeNull();
  });
});
