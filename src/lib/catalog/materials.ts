// Material catalog used by the right-panel CustomizePanel.
// MATERIAL_SWATCHES: per material family, a list of {label, hex} options
// the user can pick from. TYPE_MATERIALS: which material families are
// valid for each furniture-shape category (so a sofa shows fabric only,
// a coffee table shows wood + metal).
//
// Currently visual-only — selecting a swatch updates UI state but does
// not yet apply to the rendered 3D mesh. Session 4 will wire that up.

export type MaterialFamily = "fabric" | "wood" | "metal" | "marble" | "leather";

export interface Swatch {
  label: string;
  hex: string;
}

export const MATERIAL_SWATCHES: Record<MaterialFamily, Swatch[]> = {
  fabric: [
    { label: "Charcoal", hex: "#3A3A3A" },
    { label: "Beige", hex: "#C8B89A" },
    { label: "Navy", hex: "#2A3D5C" },
    { label: "Olive", hex: "#5C6B3A" },
    { label: "Cream", hex: "#E8DCC8" },
    { label: "Rust", hex: "#B05D3B" },
  ],
  wood: [
    { label: "Oak", hex: "#B08850" },
    { label: "Walnut", hex: "#5C3A1E" },
    { label: "Maple", hex: "#D4A560" },
    { label: "Ebony", hex: "#2A2018" },
    { label: "White", hex: "#E8E0D0" },
    { label: "Teak", hex: "#A87248" },
  ],
  metal: [
    { label: "Black", hex: "#222222" },
    { label: "Chrome", hex: "#C0C0C0" },
    { label: "Brass", hex: "#B8962E" },
    { label: "Copper", hex: "#B87333" },
  ],
  marble: [
    { label: "Carrara", hex: "#E8E8E0" },
    { label: "Black", hex: "#1C1C1C" },
    { label: "Sage", hex: "#A4B494" },
  ],
  leather: [
    { label: "Cognac", hex: "#7E4A28" },
    { label: "Black", hex: "#1A1A1A" },
    { label: "Cream", hex: "#D6C5A8" },
  ],
};

/** Given a furniture item's label/shape, decide which material families
 *  the user should be allowed to pick from. Heuristic-based since the
 *  apartamento.glb furniture doesn't carry a strict type enum. */
export function inferMaterialFamilies(label: string, shape?: string): MaterialFamily[] {
  const s = `${label} ${shape ?? ""}`.toLowerCase();
  // Lighting → metal only
  if (/lamp|light|sconce|chandelier/.test(s)) return ["metal"];
  // Soft seating → fabric (sometimes leather)
  if (/sofa|couch|armchair|bench/.test(s)) return ["fabric", "leather"];
  // Beds → fabric (headboard) + wood (frame)
  if (/bed|mattress/.test(s)) return ["fabric", "wood"];
  // Storage → wood
  if (/wardrobe|closet|dresser|bookshelf|cabinet|shelf|drawer/.test(s)) return ["wood"];
  // Tables → wood + metal + marble
  if (/table|desk|counter|island/.test(s)) return ["wood", "metal", "marble"];
  // Chairs → wood + fabric
  if (/chair|stool|seat/.test(s)) return ["wood", "fabric"];
  // Bathroom fixtures → metal + marble
  if (/sink|faucet|shower|tub|toilet|mirror/.test(s)) return ["metal", "marble"];
  // Default: wood + fabric
  return ["wood", "fabric"];
}
