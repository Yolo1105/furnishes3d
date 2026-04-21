"use client";
// Phase A — Waypoints authoring panel. Lives in LeftSidebar between the
// Placed list and the Plan View. Turning on "Edit mode" (waypointMode flag)
// enables click-to-drop on the floor plan (wired in Phase A step 5).
// This file handles the list UI, drag-reorder, label edit, pause input.

import { useStore } from "@/lib/store";
import { Plus, GripVertical, Trash2, Pencil, MousePointerClick, X, CheckCircle2, AlertTriangle, XCircle, Target, Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { useMemo, useState } from "react";
import { validateRoute } from "@/lib/tour/validation";

export function WaypointsPanel() {
  const waypoints = useStore((s) => s.customWaypoints);
  const mode = useStore((s) => s.waypointMode);
  const setMode = useStore((s) => s.setWaypointMode);
  const editingId = useStore((s) => s.editingWaypointId);
  const setEditingId = useStore((s) => s.setEditingWaypointId);
  const updateWaypoint = useStore((s) => s.updateWaypoint);
  const deleteWaypoint = useStore((s) => s.deleteWaypoint);
  const reorderWaypoints = useStore((s) => s.reorderWaypoints);
  const clearWaypoints = useStore((s) => s.clearWaypoints);
  const furniture = useStore((s) => s.furniture);
  const userWalls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);
  const lookAtArmed = useStore((s) => s.lookAtArmedWaypointId);
  const setLookAtArmed = useStore((s) => s.setLookAtArmedWaypointId);
  const setCustomWaypoints = useStore((s) => s.setCustomWaypoints);

  // Validation — re-runs when waypoints or furniture positions change.
  // Cheap enough for 10-20 waypoints on a 15m apartment that we don't
  // need to debounce. If perf becomes an issue, throttle by waypoint id.
  const validation = useMemo(
    () => validateRoute(waypoints, furniture, userWalls, openings),
    // Depend on a stable key so dragging a waypoint re-runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [waypoints.map((w) => `${w.id}:${w.x.toFixed(2)}:${w.z.toFixed(2)}`).join("|"),
     furniture.map((f) => `${f.id}:${f.x.toFixed(2)}:${f.z.toFixed(2)}:${f.visible}`).join("|"),
     userWalls.length, openings.length]
  );
  // Outgoing-segment status map: waypoint i's status = segment from i to i+1.
  const outgoingStatus = new Map<string, typeof validation.segments[number]>();
  validation.segments.forEach((seg) => outgoingStatus.set(seg.fromId, seg));

  const [dragSrcIdx, setDragSrcIdx] = useState<number | null>(null);

  const onDragStart = (e: React.DragEvent, idx: number) => {
    setDragSrcIdx(idx);
    e.dataTransfer.effectAllowed = "move";
  };
  const onDragOver = (e: React.DragEvent) => { e.preventDefault(); };
  const onDrop = (e: React.DragEvent, toIdx: number) => {
    e.preventDefault();
    if (dragSrcIdx === null || dragSrcIdx === toIdx) return;
    reorderWaypoints(dragSrcIdx, toIdx);
    setDragSrcIdx(null);
  };

  const handleExport = () => {
    const data = {
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      waypoints,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tour-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${waypoints.length} waypoints`);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result ?? ""));
        const imported = Array.isArray(parsed.waypoints) ? parsed.waypoints : [];
        if (imported.length === 0) { toast.error("No waypoints in file"); return; }
        // Re-id imported waypoints so they don't collide with existing ids.
        const reIded = imported.map((w: any) => ({
          ...w,
          id: `wp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        }));
        setCustomWaypoints(reIded);
        toast.success(`Imported ${reIded.length} waypoints`);
      } catch (err) {
        toast.error("Invalid tour file");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Total estimated time = sum of pauses + base path duration
  const totalPause = waypoints.reduce((s, w) => s + (w.pauseSeconds ?? 0), 0);
  const baseDurationSec = useStore.getState().tourDurationSec;
  const estimatedSec = baseDurationSec + totalPause;

  return (
    <div className="border-t" style={{ borderColor: "#E8DDD0" }}>
      {/* Header */}
      <div
        className="flex items-center justify-between"
        style={{ padding: "10px 16px" }}
      >
        <span style={{ fontSize: 12, fontWeight: 400, color: "#5C4A3A" }}>
          Waypoints
          {waypoints.length > 0 && (
            <span style={{ marginLeft: 6, color: "#ADA093", fontVariantNumeric: "tabular-nums" }}>
              · {waypoints.length}
            </span>
          )}
        </span>
        <button
          onClick={() => setMode(!mode)}
          className="no-focus-ring"
          style={{
            background: mode ? "transparent" : "transparent",
            border: `1px solid ${mode ? "#e7551a" : "#E8DDD0"}`,
            color: mode ? "#e7551a" : "#ADA093",
            borderRadius: 6,
            padding: "4px 10px",
            fontSize: 10,
            fontWeight: 500,
            letterSpacing: "0.03em",
            textTransform: "uppercase",
            cursor: "pointer",
          }}
        >
          {mode ? "Done" : "Edit"}
        </button>
      </div>

      {/* Edit-mode hint */}
      {mode && !lookAtArmed && (
        <div
          className="mx-4 mb-2 flex items-start gap-2 rounded-md"
          style={{ background: "transparent", border: "1px dashed #e7551a", padding: "8px 10px" }}
        >
          <MousePointerClick className="h-3 w-3 flex-shrink-0" style={{ color: "#e7551a", marginTop: 1 }} />
          <span style={{ fontSize: 10, color: "#5C4A3A", lineHeight: 1.4 }}>
            Click anywhere on the floor plan to drop a waypoint. Drag them to reorder.
          </span>
        </div>
      )}
      {mode && lookAtArmed && (
        <div
          className="mx-4 mb-2 flex items-start gap-2 rounded-md"
          style={{ background: "#FFF5ED", border: "1px solid #e7551a", padding: "8px 10px" }}
        >
          <Target className="h-3 w-3 flex-shrink-0" style={{ color: "#e7551a", marginTop: 1 }} />
          <span style={{ fontSize: 10, color: "#5C4A3A", lineHeight: 1.4, flex: 1 }}>
            Click on the floor plan to set the look-at target for this waypoint.
          </span>
          <button
            onClick={() => setLookAtArmed(null)}
            style={{ color: "#ADA093", fontSize: 10, background: "transparent", border: "none", cursor: "pointer" }}
          >
            Cancel
          </button>
        </div>
      )}

      {/* List */}
      <div className="px-2 pb-2">
        {waypoints.length === 0 && !mode && (
          <div style={{ padding: "8px 14px 12px", fontSize: 10, color: "#ADA093", lineHeight: 1.4 }}>
            No custom route. Click <strong style={{ color: "#5C4A3A" }}>Edit</strong> to
            author a tour, or start a tour now to use an auto-generated route.
          </div>
        )}
        {waypoints.map((w, i) => {
          const isEditing = w.id === editingId;
          const isLast = i === waypoints.length - 1;
          const seg = outgoingStatus.get(w.id); // segment leaving this wp
          const wpInside = validation.waypointInside.get(w.id);
          // Status of the OUTGOING segment (or the incoming-only status for last wp)
          const statusIcon = (() => {
            if (wpInside) {
              return { icon: <XCircle className="h-3 w-3" />, color: "#dc2626", tip: `Waypoint is inside ${wpInside.label}` };
            }
            if (isLast) {
              return { icon: <CheckCircle2 className="h-3 w-3" />, color: "#16a34a", tip: "Endpoint" };
            }
            if (!seg) return null;
            if (seg.status === "clean") {
              return { icon: <CheckCircle2 className="h-3 w-3" />, color: "#16a34a", tip: `Path clean · ${seg.pathLength.toFixed(1)}m` };
            }
            if (seg.status === "fallback") {
              const names = seg.clippedItems.slice(0, 3).map((c) => c.label).join(", ");
              const more = seg.clippedItems.length > 3 ? ` + ${seg.clippedItems.length - 3} more` : "";
              return { icon: <AlertTriangle className="h-3 w-3" />, color: "#d97706", tip: `Straight line through: ${names}${more}` };
            }
            return { icon: <XCircle className="h-3 w-3" />, color: "#dc2626", tip: "Unreachable" };
          })();
          return (
            <div
              key={w.id}
              draggable={mode}
              onDragStart={(e) => onDragStart(e, i)}
              onDragOver={onDragOver}
              onDrop={(e) => onDrop(e, i)}
              className="mb-1 rounded-md border"
              style={{ background: "transparent", borderColor: isEditing ? "#e7551a" : "#E8DDD0" }}
            >
              <div className="flex items-center gap-1.5 px-2 py-1.5">
                {mode && (
                  <GripVertical
                    className="h-3 w-3 cursor-grab"
                    style={{ color: "#ADA093" }}
                  />
                )}
                <div
                  className="flex h-5 w-5 items-center justify-center rounded-full"
                  style={{
                    background: "transparent",
                    border: "1px solid #e7551a",
                    color: "#e7551a",
                    fontSize: 10,
                    fontWeight: 500,
                  }}
                >
                  {i + 1}
                </div>
                {statusIcon && (
                  <span title={statusIcon.tip} style={{ color: statusIcon.color, display: "inline-flex" }}>
                    {statusIcon.icon}
                  </span>
                )}
                {isEditing ? (
                  <input
                    autoFocus
                    value={w.label ?? ""}
                    onChange={(e) => updateWaypoint(w.id, { label: e.target.value })}
                    onBlur={() => setEditingId(null)}
                    onKeyDown={(e) => { if (e.key === "Enter") setEditingId(null); }}
                    placeholder={`Waypoint ${i + 1}`}
                    className="no-focus-ring flex-1 bg-transparent"
                    style={{ fontSize: 12, color: "#5C4A3A", border: "none", outline: "none" }}
                  />
                ) : (
                  <button
                    onClick={() => mode && setEditingId(w.id)}
                    className="no-focus-ring flex-1 truncate text-left"
                    style={{ fontSize: 12, color: "#5C4A3A", fontWeight: 400 }}
                  >
                    {w.label || `Waypoint ${i + 1}`}
                  </button>
                )}
                <span style={{ fontSize: 10, color: "#ADA093", fontVariantNumeric: "tabular-nums" }}>
                  ({w.x.toFixed(1)}, {w.z.toFixed(1)})
                </span>
                {mode && (
                  <>
                    {!isEditing && (
                      <button
                        onClick={() => setEditingId(w.id)}
                        className="no-focus-ring rounded p-0.5 hover:bg-[#F5ECE2]"
                        style={{ color: "#ADA093" }}
                        title="Edit label"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      onClick={() => deleteWaypoint(w.id)}
                      className="no-focus-ring rounded p-0.5 hover:bg-red-50"
                      style={{ color: "#e7551a" }}
                      title="Delete waypoint"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
              {mode && (
                <div
                  className="flex items-center gap-2 border-t px-2 py-1"
                  style={{ borderColor: "#E8DDD0" }}
                >
                  <span style={{ fontSize: 10, color: "#ADA093" }}>Pause</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={w.pauseSeconds ?? 0}
                    onChange={(e) => updateWaypoint(w.id, { pauseSeconds: Number(e.target.value) })}
                    className="no-focus-ring w-14 rounded border bg-transparent px-1.5 py-0.5 text-right"
                    style={{ borderColor: "#E8DDD0", fontSize: 10, color: "#5C4A3A", fontVariantNumeric: "tabular-nums" }}
                  />
                  <span style={{ fontSize: 10, color: "#ADA093" }}>sec</span>
                  <button
                    onClick={() => {
                      if (lookAtArmed === w.id) setLookAtArmed(null);
                      else {
                        setLookAtArmed(w.id);
                        toast.info("Click on the floor plan to set the look-at target");
                      }
                    }}
                    className="no-focus-ring ml-auto flex items-center gap-1 rounded px-1.5 py-0.5"
                    style={{
                      background: "transparent",
                      border: `1px solid ${lookAtArmed === w.id ? "#e7551a" : "#E8DDD0"}`,
                      color: lookAtArmed === w.id ? "#e7551a" : "#ADA093",
                      fontSize: 10,
                      cursor: "pointer",
                    }}
                    title="Set camera look-at target"
                  >
                    <Target className="h-3 w-3" />
                    {w.lookAtX !== undefined ? "Face ✓" : "Face…"}
                  </button>
                  {w.lookAtX !== undefined && (
                    <button
                      onClick={() => updateWaypoint(w.id, { lookAtX: undefined, lookAtZ: undefined })}
                      className="no-focus-ring rounded px-1"
                      style={{ color: "#ADA093", fontSize: 10, background: "transparent", border: "none", cursor: "pointer" }}
                      title="Clear look-at target"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* Footer: summary + clear-all */}
        {waypoints.length > 0 && (
          <div
            className="mt-2 flex items-center justify-between rounded-md"
            style={{ padding: "6px 8px", fontSize: 10, color: "#ADA093" }}
          >
            <span style={{ fontVariantNumeric: "tabular-nums" }}>
              {validation.totalLength.toFixed(1)}m · ~{estimatedSec.toFixed(0)}s · {waypoints.length} stops
            </span>
            {mode && (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExport}
                  className="no-focus-ring flex items-center gap-1"
                  style={{ color: "#ADA093", fontSize: 10, background: "transparent", border: "none", cursor: "pointer" }}
                  title="Export tour as JSON"
                >
                  <Download className="h-3 w-3" /> Export
                </button>
                <label
                  className="no-focus-ring flex cursor-pointer items-center gap-1"
                  style={{ color: "#ADA093", fontSize: 10 }}
                  title="Import tour from JSON"
                >
                  <Upload className="h-3 w-3" /> Import
                  <input type="file" accept="application/json" onChange={handleImport} style={{ display: "none" }} />
                </label>
                <button
                  onClick={() => { clearWaypoints(); toast.success("Waypoints cleared"); }}
                  className="no-focus-ring"
                  style={{ color: "#e7551a", fontSize: 10, background: "transparent", border: "none", cursor: "pointer" }}
                >
                  Clear all
                </button>
              </div>
            )}
          </div>
        )}
        {validation.hasProblems && mode && (
          <div
            className="mt-1 rounded-md"
            style={{
              background: "transparent",
              border: "1px dashed #d97706",
              padding: "6px 10px",
              fontSize: 10,
              color: "#92400e",
              lineHeight: 1.4,
            }}
          >
            <AlertTriangle className="inline h-3 w-3" style={{ marginRight: 4, verticalAlign: "-2px" }} />
            {validation.waypointInside.size > 0
              ? `${validation.waypointInside.size} waypoint(s) placed inside furniture.`
              : `${validation.segments.filter((s) => s.usedFallback).length} segment(s) will use straight-line fallback.`}
            {" "}Drag waypoints to resolve.
          </div>
        )}
      </div>
    </div>
  );
}
