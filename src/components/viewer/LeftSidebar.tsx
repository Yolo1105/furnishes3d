"use client";

import React from "react";
import { useStore, useStoreDerived } from "@/lib/store";
import type { FurnitureItem } from "@/lib/store";
import type { CameraMode } from "@/lib/store/types";
import { Eye, EyeOff, Trash2, Play, Plus, RotateCcw, ChevronDown, ChevronRight, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { ProjectPicker } from "./ProjectPicker";
import { FloorPlan2D } from "./FloorPlan2D";
import { CatalogPanel } from "./CatalogPanel";
import { WaypointsPanel } from "./WaypointsPanel";
import { showTutorialModal } from "./TutorialModal";
import { getItemPrice, formatPrice } from "@/lib/catalog/pricing";

export function LeftSidebar() {
  const cameraMode = useStore((s) => s.cameraMode);
  const setCameraMode = useStore((s) => s.setCameraMode);
  const selectedId = useStore((s) => s.selectedId);
  const selectItem = useStore((s) => s.selectItem);
  const removeFurniture = useStore((s) => s.removeFurniture);
  const restoreFurniture = useStore((s) => s.restoreFurniture);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const overlappingIds = useStore((s) => s.overlappingIds);
  const tourActive = useStore((s) => s.tourActive);
  const { activeFurniture, removedFurniture, visibleCount, totalValue } = useStoreDerived();
  const [catalogOpen, setCatalogOpen] = React.useState(false);

  const switchMode = (m: CameraMode) => {
    if (m === "walk") setCameraMode("walk");
    else {
      if (document.pointerLockElement) document.exitPointerLock();
      setCameraMode(m);
    }
  };

  const handleStartTour = () => {
    import("@/lib/tour/defaults").then(({ generateSmartTour, generateDefaultWaypoints }) => {
      import("@/lib/tour/pathfinding").then(({ computeTourPath }) => {
        const st = useStore.getState();
        // Prefer custom waypoints, else smart tour, else legacy fallback
        let waypoints;
        if (st.customWaypoints.length >= 2) {
          waypoints = st.customWaypoints.map((w) => ({ x: w.x, z: w.z }));
        } else {
          waypoints = generateSmartTour(st.furniture, st.openings, st.roomMeta);
        }
        if (waypoints.length < 2) {
          waypoints = generateDefaultWaypoints(st.furniture);
        }
        if (waypoints.length < 2) { toast.error("Not enough waypoints"); return; }
        const path = computeTourPath(waypoints, st.furniture, st.userWalls, st.openings);
        st.startTour(path);
        if (document.pointerLockElement) document.exitPointerLock();
        setCameraMode("orbit");
        toast.success(
          st.customWaypoints.length >= 2
            ? `Tour started (${st.customWaypoints.length} waypoints)`
            : "Auto tour started (entrance → rooms → exit)"
        );
      });
    }).catch(() => toast.error("Tour module not available"));
  };

  const toggleVisibility = (id: string, current: boolean) => {
    pushSnapshot();
    updateFurniture(id, { visible: !current });
  };

  const handleDelete = (id: string, label: string) => {
    removeFurniture(id);
    toast.success(`Hidden ${label} — restore from Removed`);
  };

  const handleRestore = (id: string, label: string) => {
    restoreFurniture(id);
    toast.success(`Restored ${label}`);
  };

  return (
    <>
    <aside className="flex h-full flex-col border-r"
      style={{ width: 280, minWidth: 280, background: "#FDF8F3", borderColor: "#E8DDD0" }}>

      {/* Header with integrated project dropdown */}
      <div className="flex items-center justify-between border-b px-4"
        style={{ minHeight: 36, borderColor: "#E8DDD0", padding: "10px 16px" }}>
        <div className="flex items-center gap-1.5" style={{ fontSize: 12, fontWeight: 400 }}>
          <span style={{ color: "#e7551a" }}>Furnishes</span>
          <span style={{ color: "#B9AA9B" }}>/</span>
          <ProjectPicker />
        </div>
        <button onClick={() => showTutorialModal()}
          className="no-focus-ring rounded p-1 hover:bg-[#F5ECE2]"
          style={{ color: "#ADA093" }} title="Help & tutorial">
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Mode */}
      <div className="flex flex-col border-b" style={{ padding: "12px 16px", borderColor: "#E8DDD0" }}>
        <div className="flex gap-2">
          <ModeButton active={cameraMode === "orbit"} onClick={() => switchMode("orbit")}>Orbit</ModeButton>
          <ModeButton active={cameraMode === "walk"} onClick={() => switchMode("walk")}>Walk</ModeButton>
        </div>
        <button onClick={handleStartTour} disabled={tourActive}
          className="no-focus-ring mt-3 flex w-full items-center justify-center gap-2 transition disabled:opacity-40"
          style={{ border: "1px solid #e7551a", background: "transparent", color: "#5C4A3A",
            borderRadius: 6, padding: "8px 12px", minHeight: 34, fontSize: 12, fontWeight: 500, cursor: "pointer" }}>
          <Play className="h-3 w-3" style={{ color: "#e7551a", fill: "#e7551a" }} />
          {tourActive ? "Tour Running…" : "Start Walk Tour"}
        </button>
      </div>


      {/* Placed items header */}
      <div className="flex items-baseline justify-between border-b"
        style={{ padding: "10px 16px", borderColor: "#E8DDD0" }}>
        <span style={{ fontSize: 12, fontWeight: 400, color: "#5C4A3A" }}>
          Placed
          <span style={{ marginLeft: 6, color: "#ADA093", fontVariantNumeric: "tabular-nums" }}>
            · {visibleCount}/{activeFurniture.length}
          </span>
        </span>
        <button onClick={() => setCatalogOpen(true)}
          className="no-focus-ring flex items-center gap-1"
          style={{ background: "transparent", border: "1px solid #e7551a", borderRadius: 6,
            padding: "2px 8px", color: "#e7551a", fontSize: 10, fontWeight: 500, cursor: "pointer" }}>
          <Plus className="h-3 w-3" /> Add
        </button>
      </div>

      {/* Item list */}
      <div className="panel-scroll placed-list flex-1 overflow-y-auto px-2 py-2">
        {activeFurniture.length === 0 && (
          <div className="px-2 py-4 text-center" style={{ fontSize: 11, color: "#ADA093" }}>No items loaded</div>
        )}
        {activeFurniture.map((f) => {
          const active = f.id === selectedId;
          const isOverlapping = overlappingIds.has(f.id);
          return (
            <div key={f.id}
              className="placed-list-item group mb-1 flex items-center gap-1 rounded-md border px-2 py-1.5 transition"
              style={{
                background: active ? "#FFF5ED" : isOverlapping ? "#FFF0F0" : "transparent",
                borderColor: isOverlapping ? "#ff3333" : active ? "#e7551a" : "#E8DDD0",
              }}>
              <button onClick={(e) => { e.stopPropagation(); toggleVisibility(f.id, f.visible); }}
                className="no-focus-ring rounded p-0.5 hover:bg-[#F5ECE2]"
                style={{ color: f.visible ? "#5C4A3A" : "#B9AA9B" }}>
                {f.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              </button>
              <button onClick={() => selectItem(f.id)}
                className="no-focus-ring flex-1 truncate text-left"
                style={{ fontSize: 12, fontWeight: 400, color: active ? "#e7551a" : "#5C4A3A" }}>
                {f.label}
              </button>
              <span className="flex-shrink-0 font-mono group-hover:opacity-0"
                style={{ fontSize: 10, color: active ? "#e7551a" : "#ADA093", fontVariantNumeric: "tabular-nums", transition: "opacity 0.15s" }}>
                {formatPrice(getItemPrice(f))}
              </span>
              <button onClick={(e) => { e.stopPropagation(); handleDelete(f.id, f.label); }}
                className="no-focus-ring rounded p-0.5 opacity-0 transition group-hover:opacity-100 hover:bg-red-50"
                style={{ color: "#b45309" }}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Total value */}
      {activeFurniture.length > 0 && (
        <div className="flex items-center justify-between border-t" style={{ padding: "8px 16px", borderColor: "#E8DDD0" }}>
          <span style={{ fontSize: 10, color: "#ADA093" }}>Total value</span>
          <span className="font-mono" style={{ fontSize: 12, fontWeight: 600, color: "#e7551a", fontVariantNumeric: "tabular-nums" }}>
            {formatPrice(totalValue)}
          </span>
        </div>
      )}

      {/* Removed section */}
      {removedFurniture.length > 0 && (
        <RemovedSection items={removedFurniture} onRestore={handleRestore} />
      )}

      {/* Waypoints authoring */}
      <WaypointsPanel />

      {/* Floor plan minimap */}
      <div className="border-t" style={{ borderColor: "#E8DDD0" }}>
        <div className="flex items-center justify-between" style={{ padding: "10px 16px" }}>
          <span style={{ fontSize: 12, fontWeight: 400, color: "#5C4A3A" }}>Plan View</span>
          <div className="flex items-center gap-1">
            <PlanRotateButtons />
            <PlanWalkToggle />
          </div>
        </div>
        <div className="px-3 pb-3"><FloorPlan2D inline /></div>
      </div>
    </aside>
    <CatalogPanel open={catalogOpen} onClose={() => setCatalogOpen(false)} />
    </>
  );
}

function ModeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="no-focus-ring flex-1 transition"
      style={{ background: "transparent", color: active ? "#e7551a" : "#ADA093",
        border: `1px solid ${active ? "#e7551a" : "transparent"}`, borderRadius: 6,
        padding: "6px 12px", fontSize: 12, fontWeight: 500, letterSpacing: "0.03em",
        textTransform: "uppercase", cursor: "pointer" }}>
      {children}
    </button>
  );
}

function RemovedSection({ items, onRestore }: { items: FurnitureItem[]; onRestore: (id: string, label: string) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="border-t" style={{ borderColor: "#E8DDD0" }}>
      <button onClick={() => setOpen(!open)} className="no-focus-ring flex w-full items-center gap-1.5"
        style={{ padding: "8px 16px", fontSize: 11, fontWeight: 500, color: "#8F7F6E" }}>
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span>Removed</span>
        <span style={{ marginLeft: "auto", fontSize: 10, color: "#ADA093" }}>{items.length}</span>
      </button>
      {open && (
        <div className="px-2 pb-2">
          {items.map((f) => (
            <div key={f.id} className="group mb-1 flex items-center gap-1 rounded-md border px-2 py-1.5"
              style={{ borderColor: "#F0E6DA", borderStyle: "dashed", opacity: 0.75 }}>
              <span className="flex-1 truncate" style={{ fontSize: 12, color: "#8F7F6E", textDecoration: "line-through" }}>{f.label}</span>
              <button onClick={() => onRestore(f.id, f.label)}
                className="no-focus-ring rounded p-0.5 hover:bg-[#F5ECE2]" style={{ color: "#5C4A3A" }}>
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PlanWalkToggle() {
  const active = useStore((s) => s.planAnimActive);
  const setPlanAnimActive = useStore((s) => s.setPlanAnimActive);
  return (
    <button onClick={() => setPlanAnimActive(!active)}
      className="no-focus-ring rounded px-1.5 py-0.5 text-[10px] font-medium transition"
      style={{
        background: active ? "#e7551a" : "transparent",
        color: active ? "#fff" : "#5C4A3A",
        border: `1px solid ${active ? "#e7551a" : "#E8DDD0"}`,
        cursor: "pointer",
      }}
      title={active ? "Stop walk-through" : "Preview walk-through on plan"}>
      {active ? "■ Stop" : "▶ Walk-through"}
    </button>
  );
}

function PlanRotateButtons() {
  const cyclePlanRotation = useStore((s) => s.cyclePlanRotation);
  const planRotation = useStore((s) => s.planRotation);
  return (
    <div className="flex items-center gap-0.5">
      <button onClick={() => cyclePlanRotation(-1)}
        className="no-focus-ring flex h-5 w-5 items-center justify-center rounded transition hover:bg-[#F5ECE2]"
        style={{ color: "#ADA093", fontSize: 10, cursor: "pointer", background: "transparent", border: "none" }}
        title="Rotate plan left [">
        ↺
      </button>
      <span className="font-mono" style={{ fontSize: 9, color: "#ADA093", width: 24, textAlign: "center" }}>
        {planRotation}°
      </span>
      <button onClick={() => cyclePlanRotation(1)}
        className="no-focus-ring flex h-5 w-5 items-center justify-center rounded transition hover:bg-[#F5ECE2]"
        style={{ color: "#ADA093", fontSize: 10, cursor: "pointer", background: "transparent", border: "none" }}
        title="Rotate plan right ]">
        ↻
      </button>
    </div>
  );
}
