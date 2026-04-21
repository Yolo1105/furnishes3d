"use client";

import {
  RotateCw,
  Eye,
  EyeOff,
  Copy,
  Trash2,
  Package,
} from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { getItemPrice, formatPrice } from "@/lib/catalog/pricing";
import { nextRotation90 } from "@/lib/three/dragHelpers";
import { EmptyState } from "@/components/shared/StateDisplays";

export function InspectTab() {
  const selectedId = useStore((s) => s.selectedId);
  const furniture = useStore((s) => s.furniture);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const removeFurniture = useStore((s) => s.removeFurniture);
  const duplicateFurniture = useStore((s) => s.duplicateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const overlappingIds = useStore((s) => s.overlappingIds);

  const item = selectedId ? furniture.find((f) => f.id === selectedId) : null;

  if (!item) {
    return (
      <EmptyState
        icon={<Package className="h-6 w-6" />}
        title="Nothing selected"
        description="Click an item in the 3D scene or in the Placed list to inspect it."
      />
    );
  }

  const isOverlapping = overlappingIds.has(item.id);
  const price = getItemPrice(item);

  const handleRotate = () => {
    pushSnapshot();
    updateFurniture(item.id, { rotation: nextRotation90(item.rotation) });
    toast.success(`Rotated to ${nextRotation90(item.rotation)}°`);
  };

  const handleToggleVisible = () => {
    pushSnapshot();
    updateFurniture(item.id, { visible: !item.visible });
  };

  const handleDuplicate = () => {
    duplicateFurniture(item.id);
    toast.success(`Duplicated ${item.label}`);
  };

  const handleDelete = () => {
    removeFurniture(item.id);
    toast.success(`Hidden ${item.label}`);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header with name + overlap badge */}
      <div
        className="border-b"
        style={{ padding: "12px 14px", borderColor: "#E8DDD0" }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: "#5C4A3A",
            marginBottom: 3,
          }}
        >
          {item.label}
        </div>
        <div
          style={{
            fontSize: 10,
            color: "#ADA093",
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {item.width.toFixed(2)} × {item.depth.toFixed(2)} ×{" "}
          {item.height.toFixed(2)} m
        </div>
        {isOverlapping && (
          <div
            style={{
              marginTop: 6,
              padding: "3px 6px",
              fontSize: 10,
              color: "#B04A2A",
              background: "#FFF0F0",
              border: "1px solid #FFD0D0",
              borderRadius: 4,
              display: "inline-block",
            }}
          >
            ⚠ Overlapping another item
          </div>
        )}
      </div>

      {/* Action buttons */}
      <div
        className="border-b"
        style={{ padding: "12px 14px", borderColor: "#E8DDD0" }}
      >
        <div
          style={{ fontSize: 10, color: "#ADA093", marginBottom: 6 }}
        >
          Actions
        </div>
        <div
          className="grid gap-2"
          style={{ gridTemplateColumns: "1fr 1fr" }}
        >
          <ActionButton onClick={handleRotate} icon={<RotateCw className="h-3 w-3" />}>
            Rotate 90°
          </ActionButton>
          <ActionButton
            onClick={handleToggleVisible}
            icon={
              item.visible ? (
                <EyeOff className="h-3 w-3" />
              ) : (
                <Eye className="h-3 w-3" />
              )
            }
          >
            {item.visible ? "Hide" : "Show"}
          </ActionButton>
          <ActionButton onClick={handleDuplicate} icon={<Copy className="h-3 w-3" />}>
            Duplicate
          </ActionButton>
          <ActionButton
            onClick={handleDelete}
            icon={<Trash2 className="h-3 w-3" />}
            variant="danger"
          >
            Remove
          </ActionButton>
        </div>
      </div>

      {/* Metadata */}
      <div style={{ padding: "12px 14px" }}>
        <div style={{ fontSize: 10, color: "#ADA093", marginBottom: 6 }}>
          Placement
        </div>
        <MetaRow label="Position X" value={`${item.x.toFixed(2)} m`} />
        <MetaRow label="Position Z" value={`${item.z.toFixed(2)} m`} />
        <MetaRow label="Floor Y" value={`${item.y.toFixed(2)} m`} />
        <MetaRow label="Rotation" value={`${item.rotation}°`} />

        <div
          style={{
            fontSize: 10,
            color: "#ADA093",
            marginTop: 14,
            marginBottom: 6,
          }}
        >
          Details
        </div>
        <MetaRow label="Shape" value={String(item.shape)} />
        <MetaRow
          label="Visible"
          value={item.visible ? "yes" : "no"}
        />
        <MetaRow label="Est. price" value={formatPrice(price)} emphasize />
        {item.catalogAssetId && (
          <MetaRow label="Catalog id" value={item.catalogAssetId} />
        )}
      </div>
    </div>
  );
}

// ─── Small internals ──────────────────────────────────────────────────────

function ActionButton({
  onClick,
  icon,
  children,
  variant = "default",
}: {
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
  variant?: "default" | "danger";
}) {
  const isDanger = variant === "danger";
  return (
    <button
      onClick={onClick}
      className="no-focus-ring flex items-center justify-center gap-1.5 rounded transition hover:bg-[#F5ECE2]"
      style={{
        padding: "6px 8px",
        fontSize: 11,
        fontWeight: 500,
        color: isDanger ? "#b45309" : "#5C4A3A",
        background: "transparent",
        border: `1px solid ${isDanger ? "#EAC7A4" : "#E8DDD0"}`,
        cursor: "pointer",
      }}
    >
      {icon}
      {children}
    </button>
  );
}

function MetaRow({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  return (
    <div
      className="flex items-center justify-between"
      style={{ padding: "3px 0" }}
    >
      <span style={{ fontSize: 11, color: "#ADA093" }}>{label}</span>
      <span
        className="font-mono"
        style={{
          fontSize: 11,
          color: emphasize ? "#e7551a" : "#5C4A3A",
          fontWeight: emphasize ? 600 : 400,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </span>
    </div>
  );
}
