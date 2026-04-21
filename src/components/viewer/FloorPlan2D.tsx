"use client";

import { useRef, useState, useMemo, useEffect } from "react";
import { useStore, useStoreDerived } from "@/lib/store";
import type { FurnitureItem } from "@/lib/store/types";
import { findCollision } from "@/lib/collision";
import { doorArcPath, windowGeometry } from "@/lib/floorplan/symbols";
import { COLORS, PLAN_ANIM_DURATION_MS } from "@/lib/constants";

const PADDING = 0.8;
const ITEM_STROKE = 0.04;
const SELECTED_STROKE = 0.08;
const LABEL_SIZE = 0.18;
const WALL_COLOR = "#888";
const WALL_WIDTH = 0.08;

// ─── SVG coordinate helpers ────────────────────────────────────────────────

function svgPoint(svg: SVGSVGElement, e: React.MouseEvent | MouseEvent) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, z: 0 };
  const s = pt.matrixTransform(ctm.inverse());
  return { x: s.x, z: s.y };
}

// ─── Component ─────────────────────────────────────────────────────────────

interface Props {
  inline?: boolean;
}

export function FloorPlan2D({ inline = false }: Props) {
  const furniture = useStore((s) => s.furniture);
  const roomMeta = useStore((s) => s.roomMeta);
  const selectedId = useStore((s) => s.selectedId);
  const hoveredId = useStore((s) => s.hoveredId);
  const selectItem = useStore((s) => s.selectItem);
  const setHoveredId = useStore((s) => s.setHoveredId);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const dragItemPosition = useStore((s) => s.dragItemPosition);
  const commitDrag = useStore((s) => s.commitDrag);
  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const preventCollision = useStore((s) => s.preventCollision);
  const userWalls = useStore((s) => s.userWalls);
  const showWalls = useStore((s) => s.showWalls);
  const planRotation = useStore((s) => s.planRotation);
  const overlappingIds = useStore((s) => s.overlappingIds);
  const openings = useStore((s) => s.openings);
  const customWaypoints = useStore((s) => s.customWaypoints);
  const waypointMode = useStore((s) => s.waypointMode);
  const tourPath = useStore((s) => s.tourPath);
  const tourActive = useStore((s) => s.tourActive);
  const tourProgress = useStore((s) => s.tourProgress);
  const addWaypoint = useStore((s) => s.addWaypoint);
  const updateWaypoint = useStore((s) => s.updateWaypoint);
  const lookAtArmed = useStore((s) => s.lookAtArmedWaypointId);
  const setLookAtArmed = useStore((s) => s.setLookAtArmedWaypointId);
  const planAnimActive = useStore((s) => s.planAnimActive);
  const { activeFurniture } = useStoreDerived();

  const svgRef = useRef<SVGSVGElement>(null);
  const planGroupRef = useRef<SVGGElement>(null);
  const [dragState, setDragState] = useState<{
    id: string;
    startX: number;
    startZ: number;
    itemStartX: number;
    itemStartZ: number;
  } | null>(null);
  // Local position during drag — avoids store churn, gives instant 2D feedback
  const [dragPos, setDragPos] = useState<{ x: number; z: number } | null>(null);

  if (!roomMeta) {
    return (
      <div className="flex items-center justify-center" style={{ height: inline ? 200 : "100%", color: "#ADA093", fontSize: 11 }}>
        Loading plan…
      </div>
    );
  }

  // ViewBox with padding
  const vbX = roomMeta.minX - PADDING;
  const vbZ = roomMeta.minZ - PADDING;
  const vbW = roomMeta.width + PADDING * 2;
  const vbH = roomMeta.depth + PADDING * 2;

  // ─── Drag handlers ────────────────────────────────────────────────────

  const onItemPointerDown = (e: React.PointerEvent, item: FurnitureItem) => {
    e.stopPropagation();
    e.preventDefault();
    const svg = svgRef.current;
    if (!svg) return;
    selectItem(item.id);
    pushSnapshot();
    const pt = svgPoint(svg, e.nativeEvent);
    setDragState({
      id: item.id,
      startX: pt.x, startZ: pt.z,
      itemStartX: item.x, itemStartZ: item.z,
    });
    svg.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    const svg = svgRef.current;
    if (!svg) return;
    const item = furniture.find((f) => f.id === dragState.id);
    if (!item) return;

    const pt = svgPoint(svg, e.nativeEvent);
    const rawDx = pt.x - dragState.startX;
    const rawDz = pt.z - dragState.startZ;

    // Apply plan rotation to drag delta
    const rad = (planRotation * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const dx = cos * rawDx + sin * rawDz;
    const dz = -sin * rawDx + cos * rawDz;

    let newX = dragState.itemStartX + dx;
    let newZ = dragState.itemStartZ + dz;

    // Collision prevention
    if (preventCollision) {
      const hit = findCollision(item.id, newX, newZ, furniture);
      if (hit) return;
    }

    // Move 3D wrapper directly (fast, no store churn)
    dragItemPosition(dragState.id, newX, newZ);
    // Update local 2D position (triggers only FloorPlan2D re-render)
    setDragPos({ x: newX, z: newZ });
  };

  const onPointerUp = () => {
    if (dragState && dragPos) {
      updateFurniture(dragState.id, { x: dragPos.x, z: dragPos.z });
    }
    setDragState(null);
    setDragPos(null);
  };

  const onBgClick = (e: React.MouseEvent) => {
    if (e.target === svgRef.current) selectItem(null);
  };

  // ─── Plan rotation transform ──────────────────────────────────────────

  const cx = (roomMeta.minX + roomMeta.maxX) / 2;
  const cz = (roomMeta.minZ + roomMeta.maxZ) / 2;
  const rotateTransform = planRotation !== 0
    ? `rotate(${-planRotation}, ${cx}, ${cz})`
    : undefined;

  // ─── Render ───────────────────────────────────────────────────────────

  return (
    <svg
      ref={svgRef}
      viewBox={`${vbX} ${vbZ} ${vbW} ${vbH}`}
      preserveAspectRatio="xMidYMid meet"
      width="100%"
      height={inline ? "100%" : undefined}
      style={{
        display: "block",
        cursor: dragState ? "grabbing" : "default",
        maxHeight: inline ? 280 : undefined,
      }}
      onClick={onBgClick}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
    >
      <g ref={planGroupRef} transform={rotateTransform}>
        {/* Wall segments */}
        {showWalls && userWalls.length > 0 && (
          <g opacity={0.6}>
            {userWalls.map((seg, i) => (
              <line key={`w${i}`}
                x1={seg.x1} y1={seg.z1} x2={seg.x2} y2={seg.z2}
                stroke={WALL_COLOR} strokeWidth={WALL_WIDTH} strokeLinecap="round"
              />
            ))}
          </g>
        )}

        {/* Door arcs + window marks */}
        {showWalls && openings.length > 0 && userWalls.length > 0 && (
          <g opacity={0.5}>
            {openings.map((op) => {
              const wall = userWalls.find((w) => w.id === op.wallId);
              if (!wall) return null;
              if (op.kind === "door") {
                const d = doorArcPath(wall, op);
                return d ? <path key={op.id} d={d} fill="none" stroke="#B9AA98" strokeWidth={0.035} /> : null;
              }
              if (op.kind === "window") {
                const g = windowGeometry(wall, op);
                return (
                  <g key={op.id} stroke="#7EB8D8" strokeWidth={0.06}>
                    <line x1={g.line1.x1} y1={g.line1.z1} x2={g.line1.x2} y2={g.line1.z2} />
                    <line x1={g.line2.x1} y1={g.line2.z1} x2={g.line2.x2} y2={g.line2.z2} />
                  </g>
                );
              }
              return null;
            })}
          </g>
        )}

        {/* Furniture items */}
        {activeFurniture.filter((f) => f.visible).map((item) => {
          const isSelected = item.id === selectedId;
          const isHovered = item.id === hoveredId;
          const isOverlapping = overlappingIds.has(item.id);
          const isDragging = dragState?.id === item.id && dragPos;
          // Use drag position during drag, store position otherwise
          const ix = isDragging ? dragPos.x : item.x;
          const iz = isDragging ? dragPos.z : item.z;
          const hw = item.width / 2;
          const hd = item.depth / 2;
          const fillOpacity = isSelected ? 0.5 : isHovered ? 0.4 : isOverlapping ? 0.4 : 0.3;
          const strokeColor = isOverlapping ? "#ff3333" : isSelected ? COLORS.brandOrange : isHovered ? "#c0c0c0" : item.color;
          const sw = isSelected || isOverlapping ? SELECTED_STROKE : ITEM_STROKE;

          return (
            <g key={item.id}
              transform={item.rotation !== 0 ? `rotate(${item.rotation} ${ix} ${iz})` : undefined}
              onPointerEnter={() => setHoveredId(item.id)}
              onPointerLeave={() => setHoveredId(null)}
            >
              {/* Shape */}
              {item.shape === "circle" ? (
                <ellipse
                  cx={ix} cy={iz} rx={hw} ry={hd}
                  fill={item.color} fillOpacity={fillOpacity}
                  stroke={strokeColor} strokeWidth={sw}
                  style={{ cursor: "pointer" }}
                  onPointerDown={(e) => onItemPointerDown(e, item)}
                />
              ) : item.shape === "thin-rect" ? (
                <rect
                  x={ix - hw} y={iz - hd}
                  width={item.width} height={item.depth}
                  fill={item.color} fillOpacity={fillOpacity}
                  stroke={strokeColor} strokeWidth={sw} rx={0.01}
                  style={{ cursor: "pointer" }}
                  onPointerDown={(e) => onItemPointerDown(e, item)}
                />
              ) : (
                <rect
                  x={ix - hw} y={iz - hd}
                  width={item.width} height={item.depth}
                  fill={item.color} fillOpacity={fillOpacity}
                  stroke={strokeColor} strokeWidth={sw} rx={0.05}
                  style={{ cursor: "pointer" }}
                  onPointerDown={(e) => onItemPointerDown(e, item)}
                />
              )}

              {/* Center dot for circles */}
              {item.shape === "circle" && (
                <circle cx={ix} cy={iz} r={0.04}
                  fill={isSelected ? COLORS.brandOrange : item.color} pointerEvents="none" />
              )}

              {/* Direction indicator for rectangles */}
              {item.shape !== "circle" && (
                <polygon
                  points={`${ix},${iz - hd + 0.03} ${ix - 0.06},${iz - hd + 0.12} ${ix + 0.06},${iz - hd + 0.12}`}
                  fill={isSelected ? COLORS.brandOrange : item.color}
                  fillOpacity={0.7} pointerEvents="none"
                />
              )}

              {/* Label — counter-rotated so text stays readable */}
              {(isSelected || isHovered || Math.max(item.width, item.depth) > 0.4) && (
                <text
                  x={ix}
                  y={iz + (item.shape === "circle" ? hd + 0.15 : 0.05)}
                  textAnchor="middle" dominantBaseline="central"
                  fontSize={LABEL_SIZE}
                  fill={isSelected ? "#fff" : isHovered ? "#ddd" : "#ccc"}
                  fontWeight={isSelected ? 600 : 400}
                  pointerEvents="none"
                  style={{ userSelect: "none" }}
                  transform={item.rotation !== 0 ? `rotate(${-item.rotation} ${ix} ${iz})` : undefined}
                >
                  {item.label.length > 14 ? item.label.substring(0, 13) + "…" : item.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Tour path + animated dot */}
        {tourActive && tourPath.length > 1 && (
          <g pointerEvents="none">
            <polyline points={tourPath.map((p) => `${p.x},${p.z}`).join(" ")}
              fill="none" stroke="#e7551a" strokeWidth={0.04}
              strokeDasharray="0.15 0.08" opacity={0.5} />
            <TourDot path={tourPath} progress={tourProgress} />
          </g>
        )}

        {/* 2D walkthrough animation */}
        <PlanWalkDot />

        {/* Waypoint markers with look-at lines */}
        {customWaypoints.length > 0 && (
          <g pointerEvents="none">
            {customWaypoints.map((wp, i) => {
              const next = customWaypoints[i + 1];
              return (
                <g key={wp.id}>
                  {/* Connection line to next waypoint */}
                  {next && (
                    <line x1={wp.x} y1={wp.z} x2={next.x} y2={next.z}
                      stroke="#e7551a" strokeWidth={0.03} opacity={0.3}
                      strokeDasharray="0.06 0.06" />
                  )}
                  {/* Look-at direction line */}
                  {wp.lookAtX !== undefined && wp.lookAtZ !== undefined && (
                    <line x1={wp.x} y1={wp.z} x2={wp.lookAtX} y2={wp.lookAtZ}
                      stroke="#4a9eff" strokeWidth={0.025} opacity={0.5}
                      strokeDasharray="0.04 0.04" />
                  )}
                  {/* Waypoint dot */}
                  <circle cx={wp.x} cy={wp.z} r={0.15}
                    fill="#e7551a" fillOpacity={0.75} stroke="#fff" strokeWidth={0.03} />
                  <text x={wp.x} y={wp.z} textAnchor="middle" dominantBaseline="central"
                    fontSize={0.1} fill="#fff" fontWeight={700}>
                    {i + 1}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* Waypoint click-capture overlay (when waypointMode active) */}
        {waypointMode && (() => {
          const xs = userWalls.length > 0
            ? userWalls.flatMap((w) => [w.x1, w.x2])
            : [roomMeta.minX, roomMeta.maxX];
          const zs = userWalls.length > 0
            ? userWalls.flatMap((w) => [w.z1, w.z2])
            : [roomMeta.minZ, roomMeta.maxZ];
          const rMinX = Math.min(...xs), rMaxX = Math.max(...xs);
          const rMinZ = Math.min(...zs), rMaxZ = Math.max(...zs);
          const handleWaypointClick = (e: React.MouseEvent<SVGRectElement>) => {
            e.stopPropagation();
            const svg = svgRef.current;
            const planG = planGroupRef.current;
            if (!svg || !planG) return;
            const pt = svg.createSVGPoint();
            pt.x = e.clientX; pt.y = e.clientY;
            const ctm = planG.getScreenCTM();
            if (!ctm) return;
            const p = pt.matrixTransform(ctm.inverse());
            const st = useStore.getState();
            if (st.lookAtArmedWaypointId) {
              st.updateWaypoint(st.lookAtArmedWaypointId, { lookAtX: p.x, lookAtZ: p.y });
              st.setLookAtArmedWaypointId(null);
            } else {
              st.addWaypoint({ x: p.x, z: p.y });
            }
          };
          return (
            <>
              <g pointerEvents="none">
                <rect x={rMinX} y={rMinZ}
                  width={rMaxX - rMinX} height={rMaxZ - rMinZ}
                  fill={lookAtArmed ? "rgba(74, 158, 255, 0.10)" : "rgba(120, 160, 255, 0.12)"} />
                <text x={(rMinX + rMaxX) / 2} y={(rMinZ + rMaxZ) / 2 - 0.15}
                  textAnchor="middle" fill="#8F7F6E" fontSize={0.16}
                  fontFamily="system-ui, sans-serif">
                  {lookAtArmed ? "Click to set look-at target" : "Click to add waypoints"}
                </text>
              </g>
              <rect x={rMinX} y={rMinZ}
                width={rMaxX - rMinX} height={rMaxZ - rMinZ}
                fill="transparent" style={{ cursor: "crosshair" }}
                onClick={handleWaypointClick} />
            </>
          );
        })()}

        {/* Dimension labels */}
        {userWalls.length > 0 && (() => {
          const xs = userWalls.flatMap((w) => [w.x1, w.x2]);
          const zs = userWalls.flatMap((w) => [w.z1, w.z2]);
          const rMinX = Math.min(...xs), rMaxX = Math.max(...xs);
          const rMinZ = Math.min(...zs), rMaxZ = Math.max(...zs);
          return (
            <g pointerEvents="none">
              <text x={(rMinX + rMaxX) / 2} y={rMinZ - 0.15}
                textAnchor="middle" fill="#8F7F6E" fontSize={0.14}
                fontFamily="ui-monospace,Menlo,monospace">
                {(rMaxX - rMinX).toFixed(2)} m
              </text>
              <text x={rMinX - 0.25} y={(rMinZ + rMaxZ) / 2}
                textAnchor="middle" fill="#8F7F6E" fontSize={0.14}
                fontFamily="ui-monospace,Menlo,monospace"
                transform={`rotate(-90 ${rMinX - 0.25} ${(rMinZ + rMaxZ) / 2})`}>
                {(rMaxZ - rMinZ).toFixed(2)} m
              </text>
            </g>
          );
        })()}
      </g>
    </svg>
  );
}

// ─── TourDot: syncs with 3D tour progress on 2D plan ─────────────────────

function TourDot({ path, progress }: { path: Array<{ x: number; z: number }>; progress: number }) {
  if (path.length < 2) return null;
  const segCount = path.length - 1;
  const t = Math.max(0, Math.min(1, progress)) * segCount;
  const i = Math.min(segCount - 1, Math.floor(t));
  const lt = t - i;
  const eased = lt * lt * (3 - 2 * lt);
  const a = path[i], b = path[i + 1];
  const x = a.x + (b.x - a.x) * eased;
  const z = a.z + (b.z - a.z) * eased;
  return (
    <g>
      <circle cx={x} cy={z} r={0.25} fill="#e7551a" opacity={0.25} />
      <circle cx={x} cy={z} r={0.12} fill="#e7551a" stroke="#fff" strokeWidth={0.03} />
    </g>
  );
}

// ─── PlanWalkDot: standalone 2D walkthrough preview ──────────────────────

function PlanWalkDot() {
  const active = useStore((s) => s.planAnimActive);
  const progress = useStore((s) => s.planAnimProgress);
  const furniture = useStore((s) => s.furniture);
  const walls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);
  const customWaypoints = useStore((s) => s.customWaypoints);
  const roomMeta = useStore((s) => s.roomMeta);

  const path = useMemo(() => {
    if (!active) return [];
    let wps;
    try {
      const { generateSmartTour, generateDefaultWaypoints } = require("@/lib/tour/defaults");
      const { computeTourPath } = require("@/lib/tour/pathfinding");
      if (customWaypoints.length >= 2) {
        wps = customWaypoints.map((w) => ({ x: w.x, z: w.z }));
      } else {
        wps = generateSmartTour(furniture, openings, roomMeta);
      }
      if (wps.length < 2) wps = generateDefaultWaypoints(furniture);
      if (wps.length < 2) return [];
      return computeTourPath(wps, furniture, walls, openings);
    } catch { return []; }
  }, [active, furniture, walls, openings, customWaypoints, roomMeta]);

  useEffect(() => {
    if (!active || path.length < 2) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = (now - start) % PLAN_ANIM_DURATION_MS;
      useStore.getState().setPlanAnimProgress(elapsed / PLAN_ANIM_DURATION_MS);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, path.length]);

  if (!active || path.length < 2) return null;

  // Position along path
  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 1; i < path.length; i++) {
    const l = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    segLens.push(l); totalLen += l;
  }
  const target = Math.min(progress * totalLen, totalLen * 0.9999);
  let acc = 0, dx = path[0].x, dz = path[0].z;
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= target) {
      const t = segLens[i] > 0 ? (target - acc) / segLens[i] : 0;
      dx = path[i].x + (path[i + 1].x - path[i].x) * t;
      dz = path[i].z + (path[i + 1].z - path[i].z) * t;
      break;
    }
    acc += segLens[i];
  }

  const pathStr = path.map((p: { x: number; z: number }, i: number) => `${i === 0 ? "M" : "L"} ${p.x} ${p.z}`).join(" ");
  return (
    <g pointerEvents="none">
      <path d={pathStr} stroke="#e7551a" strokeWidth={0.10} fill="none" opacity={0.18} strokeLinecap="round" strokeLinejoin="round" />
      <path d={pathStr} stroke="#e7551a" strokeWidth={0.04} fill="none" opacity={0.55} strokeDasharray="0.18 0.12" strokeLinecap="round" />
      <circle cx={dx} cy={dz} r={0.28} fill="#e7551a" opacity={0.22} />
      <circle cx={dx} cy={dz} r={0.14} fill="#e7551a" stroke="#fff" strokeWidth={0.035} />
    </g>
  );
}
