"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { loadCatalog, spawnFromCatalog, findDropPosition, type CatalogItem } from "@/lib/catalog/catalogLoader";
import { X, Search } from "lucide-react";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function CatalogPanel({ open, onClose }: Props) {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const furniture = useStore((s) => s.furniture);
  const addFurniture = useStore((s) => s.addFurniture);
  const apartmentRoot = useStore((s) => s.apartmentRoot);
  const roomMeta = useStore((s) => s.roomMeta);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    loadCatalog()
      .then((cat) => setItems(cat.items))
      .catch(() => toast.error("Could not load catalog"))
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const filtered = search
    ? items.filter((i) => i.label.toLowerCase().includes(search.toLowerCase()) || i.category.toLowerCase().includes(search.toLowerCase()))
    : items;

  const handleAdd = (entry: CatalogItem) => {
    if (!apartmentRoot) { toast.error("Scene not ready"); return; }
    const cx = roomMeta ? (roomMeta.minX + roomMeta.maxX) / 2 : 0;
    const cz = roomMeta ? (roomMeta.minZ + roomMeta.maxZ) / 2 : 0;
    const pos = findDropPosition({ x: cx, z: cz }, entry.width, entry.depth, furniture);
    const item = spawnFromCatalog(entry, apartmentRoot, apartmentRoot, pos);
    if (!item) { toast.error("Failed to spawn item"); return; }
    addFurniture(item);
    toast.success(`Added ${entry.label}`);
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/20" onClick={onClose} />
      <div className="fixed left-1/2 top-1/2 z-50 flex w-96 -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border shadow-2xl"
        style={{ background: "#FDF8F3", borderColor: "#E8DDD0", maxHeight: "70vh" }}>
        <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: "#E8DDD0" }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: "#5C4A3A" }}>Add Furniture</span>
          <button onClick={onClose} className="no-focus-ring rounded p-1 hover:bg-[#F5ECE2]" style={{ color: "#ADA093" }}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="border-b px-4 py-2" style={{ borderColor: "#E8DDD0" }}>
          <div className="flex items-center gap-2 rounded border px-2 py-1" style={{ borderColor: "#E8DDD0" }}>
            <Search className="h-3 w-3" style={{ color: "#ADA093" }} />
            <input value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items…" className="no-focus-ring flex-1 bg-transparent text-[11px]"
              style={{ color: "#5C4A3A", border: "none", outline: "none" }} />
          </div>
        </div>
        <div className="panel-scroll flex-1 overflow-y-auto p-3">
          {loading && <div className="py-8 text-center text-[11px]" style={{ color: "#ADA093" }}>Loading catalog…</div>}
          {!loading && filtered.length === 0 && (
            <div className="py-8 text-center text-[11px]" style={{ color: "#ADA093" }}>
              {items.length === 0 ? "No catalog found. Place catalog/index.json in public/" : "No items match this search."}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            {filtered.map((item) => (
              <button key={item.id} onClick={() => handleAdd(item)}
                className="no-focus-ring flex flex-col items-start rounded-lg border p-3 text-left transition hover:bg-[#F5ECE2]"
                style={{ borderColor: "#E8DDD0", cursor: "pointer" }}>
                <span style={{ fontSize: 11, fontWeight: 500, color: "#5C4A3A" }}>{item.label}</span>
                <span style={{ fontSize: 9, color: "#ADA093", marginTop: 2 }}>
                  {item.category} · {item.width.toFixed(1)}×{item.depth.toFixed(1)}m
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
