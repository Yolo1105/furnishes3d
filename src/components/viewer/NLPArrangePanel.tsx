"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { Wand2 } from "lucide-react";
import { toast } from "sonner";

// Keyword-based local furniture arrangement — no API calls
const WALL_KEYWORDS: Record<string, "minX" | "maxX" | "minZ" | "maxZ"> = {
  "left": "minX", "west": "minX",
  "right": "maxX", "east": "maxX",
  "back": "minZ", "north": "minZ", "far": "minZ",
  "front": "maxZ", "south": "maxZ", "near": "maxZ",
};

function parsePhrase(text: string, furniture: any[], roomMeta: any): { id: string; x: number; z: number } | null {
  const lower = text.toLowerCase().trim();
  if (!lower) return null;

  // Find matching item by label substring
  const item = furniture.find((f: any) =>
    f.visible && !f.isHidden && lower.includes(f.label.toLowerCase().split(" ")[0])
  );
  if (!item || !roomMeta) return null;

  const cx = (roomMeta.minX + roomMeta.maxX) / 2;
  const cz = (roomMeta.minZ + roomMeta.maxZ) / 2;
  const pad = 0.3;

  // Check for "center" / "middle"
  if (/center|middle/.test(lower)) {
    return { id: item.id, x: cx, z: cz };
  }

  // Check for "against X wall" or "by X wall" or "near X wall"
  for (const [keyword, bound] of Object.entries(WALL_KEYWORDS)) {
    if (lower.includes(keyword)) {
      const hw = item.width / 2;
      const hd = item.depth / 2;
      let x = item.x, z = item.z;
      if (bound === "minX") { x = roomMeta.minX + hw + pad; z = cz; }
      else if (bound === "maxX") { x = roomMeta.maxX - hw - pad; z = cz; }
      else if (bound === "minZ") { z = roomMeta.minZ + hd + pad; x = cx; }
      else if (bound === "maxZ") { z = roomMeta.maxZ - hd - pad; x = cx; }
      return { id: item.id, x, z };
    }
  }

  // Check for "near <item>" or "by <item>"
  if (/near|by|next to|beside/.test(lower)) {
    const other = furniture.find((f: any) =>
      f.id !== item.id && f.visible && !f.isHidden &&
      lower.includes(f.label.toLowerCase().split(" ")[0])
    );
    if (other) {
      return { id: item.id, x: other.x + other.width / 2 + item.width / 2 + 0.2, z: other.z };
    }
  }

  return null;
}

export function NLPArrangePanel() {
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const furniture = useStore((s) => s.furniture);
  const roomMeta = useStore((s) => s.roomMeta);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);

  const handleArrange = () => {
    if (!input.trim()) return;
    setLoading(true);
    const phrases = input.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
    pushSnapshot();
    let count = 0;
    for (const phrase of phrases) {
      const result = parsePhrase(phrase, furniture, roomMeta);
      if (result) { updateFurniture(result.id, { x: result.x, z: result.z }); count++; }
    }
    setLoading(false);
    if (count > 0) { toast.success(`Arranged ${count} item(s)`); setInput(""); }
    else toast.error("Couldn't match any items. Try: \"sofa against back wall, table in center\"");
  };

  return (
    <div className="border-t" style={{ borderColor: "#E8DDD0", padding: "8px 16px" }}>
      <div className="flex items-center gap-1.5 mb-2" style={{ fontSize: 10, fontWeight: 500, color: "#ADA093", textTransform: "uppercase", letterSpacing: "0.03em" }}>
        <Wand2 className="h-3 w-3" style={{ color: "#e7551a" }} /> Quick Arrange
      </div>
      <div className="flex gap-1">
        <input value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleArrange()}
          placeholder="sofa against back wall, table in center"
          className="no-focus-ring flex-1 rounded border px-2 py-1 text-[10px]"
          style={{ borderColor: "#E8DDD0", background: "#fff", color: "#5C4A3A" }} />
        <button onClick={handleArrange} disabled={loading || !input.trim()}
          className="no-focus-ring rounded px-2 py-1 text-[10px] font-medium transition disabled:opacity-40"
          style={{ background: "#e7551a", color: "#fff", border: "none", cursor: "pointer" }}>
          Go
        </button>
      </div>
    </div>
  );
}
