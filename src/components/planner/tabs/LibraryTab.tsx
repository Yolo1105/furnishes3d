"use client";

import { useEffect, useState } from "react";
import { Search, Plus } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import {
  loadCatalog,
  spawnFromCatalog,
  findDropPosition,
  type CatalogItem,
} from "@/lib/catalog/catalogLoader";

export function LibraryTab() {
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const furniture = useStore((s) => s.furniture);
  const addFurniture = useStore((s) => s.addFurniture);
  const apartmentRoot = useStore((s) => s.apartmentRoot);
  const roomMeta = useStore((s) => s.roomMeta);

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    loadCatalog()
      .then((cat) => setItems(cat.items))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  const categories = [
    "All",
    ...Array.from(new Set(items.map((i) => i.category))).sort(),
  ];

  const filtered = items.filter((i) => {
    const matchesSearch =
      !search ||
      i.label.toLowerCase().includes(search.toLowerCase()) ||
      i.category.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = category === "All" || i.category === category;
    return matchesSearch && matchesCategory;
  });

  const handleAdd = (entry: CatalogItem) => {
    if (!apartmentRoot) {
      toast.error("Scene not ready");
      return;
    }
    const cx = roomMeta ? (roomMeta.minX + roomMeta.maxX) / 2 : 0;
    const cz = roomMeta ? (roomMeta.minZ + roomMeta.maxZ) / 2 : 0;
    const pos = findDropPosition(
      { x: cx, z: cz },
      entry.width,
      entry.depth,
      furniture
    );
    const item = spawnFromCatalog(entry, apartmentRoot, apartmentRoot, pos);
    if (!item) {
      toast.error("Failed to spawn item");
      return;
    }
    addFurniture(item);
    toast.success(`Added ${entry.label}`);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Search */}
      <div
        className="border-b"
        style={{ padding: "10px 12px", borderColor: "#E8DDD0" }}
      >
        <div
          className="flex items-center gap-2 rounded border"
          style={{
            borderColor: "#E8DDD0",
            padding: "4px 8px",
          }}
        >
          <Search className="h-3 w-3" style={{ color: "#ADA093" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search furniture…"
            className="no-focus-ring flex-1 bg-transparent"
            style={{
              color: "#5C4A3A",
              fontSize: 11,
              border: "none",
              outline: "none",
              fontFamily: "inherit",
            }}
          />
        </div>
      </div>

      {/* Category chips */}
      {!loadError && items.length > 0 && (
        <div
          className="flex flex-wrap gap-1 border-b"
          style={{ padding: "8px 12px", borderColor: "#E8DDD0" }}
        >
          {categories.map((c) => {
            const active = category === c;
            return (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className="no-focus-ring rounded"
                style={{
                  padding: "3px 8px",
                  fontSize: 10,
                  fontWeight: 500,
                  color: active ? "#FDF8F3" : "#5C4A3A",
                  background: active ? "#e7551a" : "#F5ECE2",
                  border: "1px solid",
                  borderColor: active ? "#e7551a" : "#E8DDD0",
                  cursor: "pointer",
                  textTransform: "capitalize",
                }}
              >
                {c}
              </button>
            );
          })}
        </div>
      )}

      {/* Items list */}
      <div className="panel-scroll flex-1 overflow-y-auto" style={{ padding: 8 }}>
        {loading && (
          <div
            className="py-8 text-center"
            style={{ fontSize: 11, color: "#ADA093" }}
          >
            Loading catalog…
          </div>
        )}
        {loadError && (
          <div
            className="py-8 text-center"
            style={{ fontSize: 11, color: "#ADA093", lineHeight: 1.5 }}
          >
            No catalog found.
            <br />
            Place <code>catalog/index.json</code> in <code>public/</code>.
          </div>
        )}
        {!loading && !loadError && filtered.length === 0 && items.length > 0 && (
          <div
            className="py-8 text-center"
            style={{ fontSize: 11, color: "#ADA093" }}
          >
            No items match.
          </div>
        )}
        {!loadError &&
          filtered.map((item) => (
            <div
              key={item.id}
              className="mb-1 flex items-center gap-2 rounded border transition hover:bg-[#F5ECE2]"
              style={{
                padding: "6px 8px",
                borderColor: "#E8DDD0",
              }}
            >
              <div className="flex-1 overflow-hidden">
                <div
                  className="truncate"
                  style={{ fontSize: 11, fontWeight: 500, color: "#5C4A3A" }}
                >
                  {item.label}
                </div>
                <div
                  style={{
                    fontSize: 9,
                    color: "#ADA093",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {item.category} · {item.width.toFixed(1)}×
                  {item.depth.toFixed(1)}m
                </div>
              </div>
              <button
                onClick={() => handleAdd(item)}
                className="no-focus-ring rounded"
                title="Add to room"
                style={{
                  padding: 4,
                  color: "#e7551a",
                  background: "transparent",
                  border: "1px solid #e7551a",
                  cursor: "pointer",
                }}
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}
