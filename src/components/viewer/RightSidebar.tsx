"use client";

import React, { useState, useMemo } from "react";
import { useStore } from "@/lib/store";
import { X, RotateCw, Trash2, Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { nextRotation90 } from "@/lib/three/dragHelpers";
import { getItemPrice, formatPrice } from "@/lib/catalog/pricing";
import { MATERIAL_SWATCHES, inferMaterialFamilies, type MaterialFamily } from "@/lib/catalog/materials";
import { applyMaterialOverride, clearMaterialOverride } from "@/lib/three/materialOverride";
import { checkWalkability } from "@/lib/tour/walkability";
import { HealthPanel } from "./HealthPanel";
import type * as THREE from "three";

export function RightSidebar() {
  const selectedId = useStore((s) => s.selectedId);
  const furniture = useStore((s) => s.furniture);
  const selectItem = useStore((s) => s.selectItem);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const removeFurniture = useStore((s) => s.removeFurniture);
  const duplicateFurniture = useStore((s) => s.duplicateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const item = furniture.find((f) => f.id === selectedId) ?? null;

  return (
    <aside className="panel-scroll flex h-full flex-col overflow-y-auto"
      style={{ width: 280, minWidth: 280, background: "#FDF8F3",
        boxShadow: "-2px 0 8px rgba(92, 74, 58, 0.06)",
        fontSize: 12, color: "#5C4A3A", fontWeight: 400, letterSpacing: "0.01em", lineHeight: 1.4 }}>

      <div className="flex items-center gap-1 border-b" style={{ padding: "8px 12px", borderColor: "#E8DDD0" }}>
        <span style={{ border: "1px solid #e7551a", color: "#e7551a", background: "transparent",
          borderRadius: 6, padding: "6px 12px", fontSize: 12, fontWeight: 500,
          letterSpacing: "0.03em", textTransform: "uppercase" }}>
          {item ? "Selected" : "Details"}
        </span>
        {item && (
          <button onClick={() => selectItem(null)} className="no-focus-ring ml-auto rounded p-1 hover:bg-[#F5ECE2]" style={{ color: "#ADA093" }}>
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      <WalkabilityBadge />

      <HealthPanel />

      <RestoreOriginalScene />

      <StyleTransferButton />

      {!item && (
        <div className="flex flex-1 flex-col gap-3 px-4 py-4" style={{ fontSize: 11, color: "#5C4A3A" }}>
          <div className="font-semibold">Nothing selected</div>
          <p style={{ color: "#ADA093" }}>Click any furniture item to see its details.</p>
          <div className="mt-4 rounded-md border p-3" style={{ borderColor: "#E8DDD0" }}>
            <div className="mb-2" style={{ fontSize: 12, fontWeight: 400 }}>Keyboard</div>
            <Shortcut label="Rotate 90°" keys="R" />
            <Shortcut label="Hide / show" keys="V" />
            <Shortcut label="Duplicate" keys="⌘D" />
            <Shortcut label="Delete" keys="Del" />
            <Shortcut label="Undo / Redo" keys="⌘Z / ⇧⌘Z" />
            <Shortcut label="Collision guard" keys="C" />
            <Shortcut label="Rotate plan" keys="[ / ]" />
            <Shortcut label="Deselect" keys="Esc" />
          </div>
        </div>
      )}

      {item && (
        <div className="flex flex-1 flex-col gap-3 px-4 py-4">
          <div className="truncate text-sm font-semibold" style={{ color: "#5C4A3A" }}>{item.label}</div>
          <dl className="space-y-1.5" style={{ fontSize: 11 }}>
            <Row label="Shape" value={String(item.shape)} />
            <Row label="Size" value={`${item.width.toFixed(2)} × ${item.depth.toFixed(2)} × ${item.height.toFixed(2)} m`} />
            <Row label="Position" value={`${item.x.toFixed(2)}, ${item.z.toFixed(2)}`} />
            <Row label="Rotation" value={`${item.rotation}°`} />
          </dl>
          <div className="grid grid-cols-2 gap-2 border-t pt-3" style={{ borderColor: "#E8DDD0" }}>
            <ActionButton onClick={() => { pushSnapshot(); updateFurniture(item.id, { rotation: nextRotation90(item.rotation) }); toast.success(`Rotated → ${nextRotation90(item.rotation)}°`); }}
              icon={<RotateCw className="h-3 w-3" />} label="Rotate 90°" shortcut="R" />
            <ActionButton onClick={() => { pushSnapshot(); updateFurniture(item.id, { visible: !item.visible }); }}
              icon={item.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              label={item.visible ? "Hide" : "Show"} shortcut="V" />
            <ActionButton onClick={() => { duplicateFurniture(item.id); toast.success(`Duplicated`); }}
              icon={<Copy className="h-3 w-3" />} label="Duplicate" shortcut="⌘D" />
            <ActionButton onClick={() => { removeFurniture(item.id); toast.success(`Deleted`); }}
              icon={<Trash2 className="h-3 w-3" />} label="Delete" shortcut="Del" danger />
          </div>
          <CustomizePanel itemId={item.id} itemLabel={item.label} itemShape={item.shape}
            price={getItemPrice(item)} wrapperGroup={item.wrapperGroup} />
        </div>
      )}
    </aside>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (<div className="flex justify-between gap-2"><dt style={{ color: "#ADA093" }}>{label}</dt><dd className="truncate text-right font-mono" style={{ color: "#5C4A3A" }}>{value}</dd></div>);
}
function Shortcut({ label, keys }: { label: string; keys: string }) {
  return (<div className="mb-1 flex items-center justify-between gap-2" style={{ fontSize: 10 }}><span style={{ color: "#5C4A3A" }}>{label}</span><kbd className="rounded border px-1.5 py-0.5 font-mono" style={{ fontSize: 9, background: "#FFFFFF", borderColor: "#E8DDD0", color: "#5C4A3A" }}>{keys}</kbd></div>);
}
function ActionButton({ onClick, icon, label, shortcut, danger }: { onClick: () => void; icon: React.ReactNode; label: string; shortcut?: string; danger?: boolean }) {
  return (
    <button onClick={onClick} title={shortcut ? `${label} (${shortcut})` : label}
      className="no-focus-ring flex flex-col items-center gap-0.5 transition hover:brightness-[0.97]"
      style={{ background: "transparent", border: `1px solid ${danger ? "#e7551a" : "#E8DDD0"}`, borderRadius: 6, padding: 8, color: danger ? "#e7551a" : "#5C4A3A", fontSize: 10, fontWeight: 500, cursor: "pointer" }}>
      <span className="flex items-center gap-1">{icon}<span>{label}</span></span>
      {shortcut && <span style={{ color: "#ADA093", fontSize: 9 }}>{shortcut}</span>}
    </button>
  );
}

// ─── Customize panel ─────────────────────────────────────────────────────

function CustomizePanel({ itemId, itemLabel, itemShape, price, wrapperGroup }: {
  itemId: string; itemLabel: string; itemShape?: string; price: number; wrapperGroup?: THREE.Object3D;
}) {
  const families = useMemo(() => inferMaterialFamilies(itemLabel, itemShape), [itemLabel, itemShape]);
  const [familyIdx, setFamilyIdx] = useState(0);
  const [swatchIdx, setSwatchIdx] = useState<number | null>(null);
  useMemo(() => { setFamilyIdx(0); setSwatchIdx(null); }, [itemId]);

  const activeFamily: MaterialFamily = families[Math.min(familyIdx, families.length - 1)] ?? "wood";
  const swatches = MATERIAL_SWATCHES[activeFamily] ?? [];
  const activeSwatch = swatchIdx !== null ? swatches[Math.min(swatchIdx, swatches.length - 1)] : null;

  const handleSwatchClick = (i: number, family: MaterialFamily, hex: string) => {
    setSwatchIdx(i);
    if (wrapperGroup) applyMaterialOverride(wrapperGroup, family, hex);
  };
  const handleReset = () => {
    setSwatchIdx(null);
    if (wrapperGroup) clearMaterialOverride(wrapperGroup);
  };

  return (
    <div className="flex flex-col gap-3 border-t pt-3" style={{ borderColor: "#E8DDD0" }}>
      <div className="flex items-baseline justify-between">
        <span style={{ fontSize: 11, fontWeight: 500, color: "#5C4A3A" }}>Customize</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: "#e7551a", fontVariantNumeric: "tabular-nums" }}>{formatPrice(price)}</span>
      </div>
      {families.length > 1 && (
        <div>
          <div style={{ fontSize: 10, color: "#ADA093", marginBottom: 4 }}>Material</div>
          <div className="flex flex-wrap gap-1">
            {families.map((f, i) => (
              <button key={f} onClick={() => { setFamilyIdx(i); setSwatchIdx(null); if (wrapperGroup) clearMaterialOverride(wrapperGroup); }}
                className="no-focus-ring rounded px-2 py-0.5 text-[10px] capitalize transition"
                style={{ background: familyIdx === i ? "#e7551a" : "transparent", color: familyIdx === i ? "#FFFFFF" : "#5C4A3A",
                  border: `1px solid ${familyIdx === i ? "#e7551a" : "#E8DDD0"}` }}>
                {f}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <div style={{ fontSize: 10, color: "#ADA093", marginBottom: 6 }}>
          {families.length > 1 ? "Finish" : `${activeFamily.charAt(0).toUpperCase()}${activeFamily.slice(1)} finish`}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((s, i) => (
            <button key={s.label} onClick={() => handleSwatchClick(i, activeFamily, s.hex)} title={s.label}
              className="no-focus-ring" style={{ width: 22, height: 22, borderRadius: "50%", background: s.hex,
                border: swatchIdx === i ? "2px solid #e7551a" : "1px solid #E8DDD0", cursor: "pointer", padding: 0,
                outline: swatchIdx === i ? "1px solid #FDF8F3" : "none", outlineOffset: -3 }} />
          ))}
        </div>
        {activeSwatch && <div style={{ fontSize: 10, color: "#5C4A3A", marginTop: 4 }}>{activeSwatch.label}</div>}
      </div>
      {activeSwatch && (
        <button onClick={handleReset} className="no-focus-ring rounded border px-2 py-1 text-[10px] transition hover:bg-[#F5ECE2]"
          style={{ borderColor: "#E8DDD0", color: "#5C4A3A" }}>Reset to original</button>
      )}
      <div style={{ fontSize: 9, color: "#B9AA9B", fontStyle: "italic", lineHeight: 1.4 }}>
        Material previews are real-time but reset on reload.
      </div>
    </div>
  );
}

function WalkabilityBadge() {
  const furniture = useStore((s) => s.furniture);
  const walls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);
  const roomMeta = useStore((s) => s.roomMeta);

  const result = useMemo(
    () => checkWalkability(furniture, walls, openings, roomMeta),
    [furniture, walls, openings, roomMeta],
  );

  if (result.total === 0) return null;
  const pct = Math.round(result.coverage * 100);
  const ok = result.walkable;
  const bg = ok ? "#F3F8EF" : "#FDF0EC";
  const fg = ok ? "#4A7548" : "#B04A2A";
  const dot = ok ? "#7CAE7A" : "#E66B47";
  const label = ok ? "Walkable" : "Partially blocked";
  return (
    <div className="flex items-center gap-2 border-b"
      style={{ padding: "6px 12px", borderColor: "#E8DDD0", background: bg, fontSize: 11 }}
      title={`${result.reachable} of ${result.total} floor cells reachable from a door`}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: dot }} />
      <span style={{ color: fg, fontWeight: 500 }}>{label}</span>
      <span className="ml-auto font-mono" style={{ color: fg, fontVariantNumeric: "tabular-nums" }}>{pct}%</span>
    </div>
  );
}

/** RestoreOriginalScene — only shown for projects with sceneSource="room-director"
 *  AND a frozen originalScene snapshot. Clicking restores the AI's original
 *  output with undo support via history stack. */
function RestoreOriginalScene() {
  const sceneSource = useStore((s) => s.sceneSource);
  const currentProjectId = useStore((s) => s.currentProjectId);
  const [hasOriginal, setHasOriginal] = useState(false);

  React.useEffect(() => {
    let cancelled = false;
    async function check() {
      if (!currentProjectId || sceneSource !== "room-director") {
        if (!cancelled) setHasOriginal(false);
        return;
      }
      const { loadProject } = await import("@/lib/projects/projectStore");
      const p = await loadProject(currentProjectId);
      if (!cancelled) setHasOriginal(!!p?.originalScene);
    }
    check();
    return () => { cancelled = true; };
  }, [currentProjectId, sceneSource]);

  const handleRestore = async () => {
    if (!confirm("Restore to the AI's original generated scene? Your current edits will be pushed to undo stack.")) return;
    const { resetToOriginalScene } = await import("@/lib/projects/projectLifecycle");
    await resetToOriginalScene();
  };

  if (!hasOriginal) return null;

  return (
    <div className="border-b" style={{ borderColor: "#E8DDD0", padding: "8px 12px" }}>
      <button
        type="button"
        onClick={handleRestore}
        className="w-full rounded border px-2 py-1.5 text-[11px]"
        style={{
          borderColor: "#E8DDD0",
          background: "white",
          color: "#5C4A3A",
        }}
      >
        ↺ Restore to original generated scene
      </button>
    </div>
  );
}

/** StyleTransferButton — opens the modal for cross-room style transfer. */
function StyleTransferButton() {
  const [open, setOpen] = useState(false);
  const furniture = useStore((s) => s.furniture);

  // Hide if scene is empty — nothing to tint
  if (furniture.length === 0) return null;

  return (
    <>
      <div className="border-b" style={{ borderColor: "#E8DDD0", padding: "8px 12px" }}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full rounded border px-2 py-1.5 text-[11px]"
          style={{
            borderColor: "#E8DDD0",
            background: "white",
            color: "#5C4A3A",
          }}
        >
          ✨ Transfer style from another room
        </button>
      </div>
      {open && <StyleTransferModalLazy onClose={() => setOpen(false)} />}
    </>
  );
}

function StyleTransferModalLazy({ onClose }: { onClose: () => void }) {
  const [Comp, setComp] = useState<React.ComponentType<{
    open: boolean;
    onClose: () => void;
  }> | null>(null);

  React.useEffect(() => {
    import("./StyleTransferModal").then((m) =>
      setComp(() => m.StyleTransferModal)
    );
  }, []);

  if (!Comp) return null;
  return <Comp open={true} onClose={onClose} />;
}
