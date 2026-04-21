// Build the per-request context block that gets passed to the planner
// prompt. Kept intentionally compact — item IDs, labels, footprints,
// current positions, plus room bounds, openings, and active
// requirements.
//
// We explicitly DO NOT send the GLB or raw meshes — only the
// planar geometric summary the model needs to reason.

import type {
  FurnitureItem,
  Opening,
  RoomMeta,
} from "@/lib/store/types";
import type { RequirementsState } from "@/lib/store/requirements-slice";

export interface BuildContextInput {
  furniture: readonly FurnitureItem[];
  openings: readonly Opening[];
  roomMeta: RoomMeta | null;
  requirements: RequirementsState;
}

function fmt(n: number): string {
  return n.toFixed(2);
}

export function buildPlannerContext(input: BuildContextInput): string {
  const { furniture, openings, roomMeta, requirements } = input;
  const parts: string[] = [];

  // Room bounds
  if (roomMeta) {
    parts.push(
      [
        "ROOM:",
        `  x range: ${fmt(roomMeta.minX)} .. ${fmt(roomMeta.maxX)}`,
        `  z range: ${fmt(roomMeta.minZ)} .. ${fmt(roomMeta.maxZ)}`,
        `  width:   ${fmt(roomMeta.width)} m`,
        `  depth:   ${fmt(roomMeta.depth)} m`,
      ].join("\n"),
    );
  } else {
    parts.push("ROOM: (bounds not available)");
  }

  // Doors and windows
  const doors = openings.filter((o) => o.kind === "door");
  const windows = openings.filter((o) => o.kind === "window");
  if (doors.length > 0) {
    const rows = doors.map((d) => {
      const cx = (d.x1 + d.x2) / 2;
      const cz = (d.z1 + d.z2) / 2;
      return `  door ${d.id} at (${fmt(cx)}, ${fmt(cz)})`;
    });
    parts.push(["DOORS:", ...rows].join("\n"));
  }
  if (windows.length > 0) {
    const rows = windows.map((w) => {
      const cx = (w.x1 + w.x2) / 2;
      const cz = (w.z1 + w.z2) / 2;
      return `  window ${w.id} at (${fmt(cx)}, ${fmt(cz)})`;
    });
    parts.push(["WINDOWS:", ...rows].join("\n"));
  }

  // Furniture (visible only; we don't ask the AI to move hidden items)
  const visible = furniture.filter((f) => f.visible && !f.isHidden);
  if (visible.length > 0) {
    const rows = visible.map((f) => {
      return `  ${f.id}  "${f.label}"  pos=(${fmt(f.x)},${fmt(f.z)})  size=(${fmt(
        f.width,
      )}×${fmt(f.depth)})  rot=${f.rotation}°`;
    });
    parts.push(["FURNITURE:", ...rows].join("\n"));
  } else {
    parts.push("FURNITURE: (none placed)");
  }

  // Requirements
  const mustKeys = Object.keys(requirements.mustInclude).filter(
    (k) => requirements.mustInclude[k],
  );
  const optKeys = Object.keys(requirements.optionalInclude).filter(
    (k) => requirements.optionalInclude[k],
  );
  parts.push(
    [
      "REQUIREMENTS:",
      `  mustInclude:     [${mustKeys.join(", ") || "(none)"}]`,
      `  optionalInclude: [${optKeys.join(", ") || "(none)"}]`,
      `  walkwayMinCm:    ${requirements.walkwayMinCm}`,
      `  doorClearance:   ${requirements.doorClearance}`,
      `  windowAccess:    ${requirements.windowAccess}`,
      `  bedAgainstWall:  ${requirements.bedAgainstWall}`,
      `  flowVsStorage:   ${requirements.flowVsStorage} (0=flow, 100=storage)`,
      `  opennessVsCozy:  ${requirements.opennessVsCozy} (0=open, 100=cozy)`,
    ].join("\n"),
  );

  return parts.join("\n\n");
}
