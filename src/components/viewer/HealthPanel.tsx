"use client";

/**
 * HealthPanel — compact, always-visible validation panel for the viewer.
 *
 * Reuses the planner's validate() + computeFix() directly (same input shape,
 * same store). Differs from /planner's HealthTab in three ways:
 *   1. Compact layout — one section in the right sidebar, not a full tab
 *   2. Collapses by default when status is green (nothing to show)
 *   3. Links to /planner for full Requirements/Explain/Inspect tabs
 *
 * This gives users live validation feedback while dragging furniture in
 * the viewer, without forcing them to leave for /planner.
 */

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ChevronDown,
  ChevronRight,
  Wrench,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import { validate } from "@/lib/health/validator";
import { computeFix } from "@/lib/health/fixes";
import type { Issue } from "@/lib/health/issues";

export function HealthPanel() {
  const furniture = useStore((s) => s.furniture);
  const walls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);
  const roomMeta = useStore((s) => s.roomMeta);

  // Read planner settings if they exist; reasonable defaults otherwise
  const walkwayMinCm = usePlannerStore((s) => s.walkwayMinCm);
  const doorClearance = usePlannerStore((s) => s.doorClearance);
  const windowAccess = usePlannerStore((s) => s.windowAccess);
  const bedAgainstWall = usePlannerStore((s) => s.bedAgainstWall);

  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const selectItem = useStore((s) => s.selectItem);

  const [expanded, setExpanded] = useState(false);

  const report = useMemo(
    () =>
      validate({
        furniture,
        walls,
        openings,
        roomMeta,
        settings: {
          walkwayMinCm,
          doorClearance,
          windowAccess,
          bedAgainstWall,
        },
      }),
    [
      furniture,
      walls,
      openings,
      roomMeta,
      walkwayMinCm,
      doorClearance,
      windowAccess,
      bedAgainstWall,
    ]
  );

  // Pre-compute fixability for all issues (same pattern as HealthTab)
  const fixabilityById = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const issue of report.issues) {
      if (!issue.fixId) {
        map.set(issue.id, false);
        continue;
      }
      const r = computeFix({ issue, furniture, walls, openings, roomMeta });
      map.set(issue.id, !!r?.valid);
    }
    return map;
  }, [report.issues, furniture, walls, openings, roomMeta]);

  const handleApplyFix = (issue: Issue) => {
    const result = computeFix({ issue, furniture, walls, openings, roomMeta });
    if (!result || !result.valid) {
      toast.error("No safe auto-fix available");
      return;
    }
    pushSnapshot();
    for (const m of result.moves) {
      const patch: Parameters<typeof updateFurniture>[1] = {};
      if (m.x !== undefined) patch.x = m.x;
      if (m.z !== undefined) patch.z = m.z;
      if (m.rotation !== undefined) patch.rotation = m.rotation;
      updateFurniture(m.id, patch);
    }
    toast.success(result.description);
  };

  const statusConfig = {
    green: {
      Icon: CheckCircle2,
      text: "All checks pass",
      dot: "#6CBF7A",
      bg: "#EEF9F0",
      border: "#CFE9D4",
      fg: "#2F7A3D",
    },
    warning: {
      Icon: AlertTriangle,
      text: `${report.issues.length} issue${report.issues.length === 1 ? "" : "s"}`,
      dot: "#E0A845",
      bg: "#FBF3D8",
      border: "#E8C97A",
      fg: "#7A5F1C",
    },
    blocked: {
      Icon: XCircle,
      text: `${report.issues.filter((i) => i.severity === "blocked").length} blocked`,
      dot: "#B85C4A",
      bg: "#FBEEE8",
      border: "#E8B8AA",
      fg: "#8A3B28",
    },
  }[report.overall];

  const StatusIcon = statusConfig.Icon;
  const canExpand = report.issues.length > 0;
  const isOpen = expanded && canExpand;

  return (
    <div
      className="border-b"
      style={{ borderColor: "#E8DDD0" }}
    >
      {/* Header — always visible */}
      <button
        type="button"
        onClick={() => canExpand && setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
        style={{
          background: statusConfig.bg,
          borderBottom: isOpen ? `1px solid ${statusConfig.border}` : "none",
        }}
        disabled={!canExpand}
      >
        <StatusIcon
          style={{ width: 14, height: 14, color: statusConfig.fg, flexShrink: 0 }}
        />
        <span
          style={{ fontSize: 11, color: statusConfig.fg, fontWeight: 500 }}
        >
          Health · {statusConfig.text}
        </span>
        {canExpand && (
          <span
            className="ml-auto"
            style={{ color: statusConfig.fg, opacity: 0.7 }}
          >
            {isOpen ? (
              <ChevronDown style={{ width: 12, height: 12 }} />
            ) : (
              <ChevronRight style={{ width: 12, height: 12 }} />
            )}
          </span>
        )}
      </button>

      {/* Chips row — always shown */}
      <div className="flex flex-wrap gap-1 px-3 py-2">
        {report.chips.map((chip) => {
          const chipColor =
            chip.status === "ok"
              ? "#6CBF7A"
              : chip.status === "warning"
                ? "#E0A845"
                : "#B85C4A";
          return (
            <span
              key={chip.label}
              className="inline-flex items-center gap-1 rounded"
              style={{
                padding: "2px 6px",
                background: "white",
                border: "1px solid #E8DDD0",
                fontSize: 10,
                color: "#5C4A3A",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: chipColor,
                }}
              />
              {chip.label}
            </span>
          );
        })}
      </div>

      {/* Expanded issues list */}
      {isOpen && (
        <div className="flex flex-col gap-1 px-3 pb-3">
          {report.issues.map((issue) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              canFix={fixabilityById.get(issue.id) ?? false}
              onApplyFix={() => handleApplyFix(issue)}
              onSelect={() => {
                if (issue.affectedItemIds[0]) {
                  selectItem(issue.affectedItemIds[0]);
                }
              }}
            />
          ))}

          <a
            href="/planner"
            className="mt-2 inline-flex items-center gap-1 text-[10px]"
            style={{ color: "#8A7461" }}
          >
            <ExternalLink style={{ width: 10, height: 10 }} />
            Full planner with Requirements, Explain, Options
          </a>
        </div>
      )}
    </div>
  );
}

function IssueRow({
  issue,
  canFix,
  onApplyFix,
  onSelect,
}: {
  issue: Issue;
  canFix: boolean;
  onApplyFix: () => void;
  onSelect: () => void;
}) {
  const sevColor = {
    blocked: "#B85C4A",
    warning: "#E0A845",
    info: "#8A7461",
  }[issue.severity];

  return (
    <div
      className="flex items-start gap-1.5 rounded px-2 py-1.5"
      style={{
        background: "white",
        border: "1px solid #E8DDD0",
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: sevColor,
          marginTop: 5,
          flexShrink: 0,
        }}
      />
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onSelect}
          className="block w-full text-left"
          style={{ fontSize: 11, color: "#5C4A3A", fontWeight: 500 }}
          title="Select affected piece"
        >
          {issue.title}
        </button>
        <div style={{ fontSize: 10, color: "#8A7461", marginTop: 1 }}>
          {issue.description}
        </div>
      </div>
      {canFix && (
        <button
          type="button"
          onClick={onApplyFix}
          className="flex-shrink-0 rounded"
          style={{
            padding: "3px 6px",
            background: "#C4915A",
            color: "white",
            fontSize: 10,
          }}
          title="Apply auto-fix"
        >
          <Wrench style={{ width: 10, height: 10 }} />
        </button>
      )}
    </div>
  );
}
