"use client";

import { Eye, EyeOff, Trash2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useStore, useStoreDerived } from "@/lib/store";
import { getItemPrice, formatPrice } from "@/lib/catalog/pricing";

export function PlacedTab() {
  const { activeFurniture, visibleCount, totalValue } = useStoreDerived();
  const selectedId = useStore((s) => s.selectedId);
  const selectItem = useStore((s) => s.selectItem);
  const removeFurniture = useStore((s) => s.removeFurniture);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const overlappingIds = useStore((s) => s.overlappingIds);

  const toggleVisibility = (id: string, current: boolean) => {
    pushSnapshot();
    updateFurniture(id, { visible: !current });
  };

  const handleDelete = (id: string, label: string) => {
    removeFurniture(id);
    toast.success(`Hidden ${label}`);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="flex items-baseline justify-between border-b"
        style={{ padding: "10px 12px", borderColor: "#E8DDD0" }}
      >
        <span style={{ fontSize: 11, color: "#5C4A3A", fontWeight: 500 }}>
          In room
          <span
            style={{
              marginLeft: 6,
              color: "#ADA093",
              fontVariantNumeric: "tabular-nums",
              fontWeight: 400,
            }}
          >
            · {visibleCount}/{activeFurniture.length}
          </span>
        </span>
      </div>

      {/* List */}
      <div
        className="panel-scroll flex-1 overflow-y-auto"
        style={{ padding: "6px 8px" }}
      >
        {activeFurniture.length === 0 && (
          <div
            className="text-center"
            style={{
              padding: "32px 16px",
              fontSize: 11,
              color: "#ADA093",
              lineHeight: 1.5,
            }}
          >
            No items placed yet.
            <br />
            Use Kits or Library to add furniture.
          </div>
        )}
        {activeFurniture.map((f) => {
          const active = f.id === selectedId;
          const isOverlapping = overlappingIds.has(f.id);
          return (
            <div
              key={f.id}
              className="group mb-1 flex items-center gap-1 rounded border transition"
              style={{
                padding: "6px 8px",
                background: active
                  ? "#FFF5ED"
                  : isOverlapping
                  ? "#FFF0F0"
                  : "transparent",
                borderColor: isOverlapping
                  ? "#ff3333"
                  : active
                  ? "#e7551a"
                  : "#E8DDD0",
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleVisibility(f.id, f.visible);
                }}
                className="no-focus-ring rounded hover:bg-[#F5ECE2]"
                title={f.visible ? "Hide" : "Show"}
                style={{
                  padding: 2,
                  color: f.visible ? "#5C4A3A" : "#B9AA9B",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {f.visible ? (
                  <Eye className="h-3 w-3" />
                ) : (
                  <EyeOff className="h-3 w-3" />
                )}
              </button>
              <button
                onClick={() => selectItem(f.id)}
                className="no-focus-ring flex-1 truncate text-left"
                style={{
                  fontSize: 11,
                  fontWeight: 400,
                  color: active ? "#e7551a" : "#5C4A3A",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {f.label}
              </button>
              {isOverlapping && (
                <span
                  title="Overlaps another item"
                  style={{ color: "#B04A2A", display: "flex" }}
                >
                  <AlertTriangle className="h-3 w-3" />
                </span>
              )}
              <span
                className="flex-shrink-0 font-mono group-hover:opacity-0"
                style={{
                  fontSize: 10,
                  color: active ? "#e7551a" : "#ADA093",
                  fontVariantNumeric: "tabular-nums",
                  transition: "opacity 0.15s",
                }}
              >
                {formatPrice(getItemPrice(f))}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(f.id, f.label);
                }}
                className="no-focus-ring rounded opacity-0 transition group-hover:opacity-100 hover:bg-red-50"
                title="Hide"
                style={{
                  padding: 2,
                  color: "#b45309",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Total */}
      {activeFurniture.length > 0 && (
        <div
          className="flex items-center justify-between border-t"
          style={{ padding: "8px 12px", borderColor: "#E8DDD0" }}
        >
          <span style={{ fontSize: 10, color: "#ADA093" }}>Total value</span>
          <span
            className="font-mono"
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "#e7551a",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {formatPrice(totalValue)}
          </span>
        </div>
      )}
    </div>
  );
}
