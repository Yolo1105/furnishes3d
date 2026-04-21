"use client";

import { useMemo } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Wrench,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import { validate } from "@/lib/health/validator";
import { computeFix } from "@/lib/health/fixes";
import { computeScores } from "@/lib/scoring";
import type { Issue, ValidationChip } from "@/lib/health/issues";

export function HealthTab() {
  const furniture = useStore((s) => s.furniture);
  const walls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);
  const roomMeta = useStore((s) => s.roomMeta);

  // Pull every requirement the validator and scorer need, individually
  // (Zustand resubscribes per selector, so this only re-renders when
  // one of these specific fields changes).
  const flowVsStorage = usePlannerStore((s) => s.flowVsStorage);
  const opennessVsCozy = usePlannerStore((s) => s.opennessVsCozy);
  const walkwayMinCm = usePlannerStore((s) => s.walkwayMinCm);
  const doorClearance = usePlannerStore((s) => s.doorClearance);
  const windowAccess = usePlannerStore((s) => s.windowAccess);
  const bedAgainstWall = usePlannerStore((s) => s.bedAgainstWall);

  const pushSnapshot = useStore((s) => s.pushSnapshot);
  const updateFurniture = useStore((s) => s.updateFurniture);
  const selectItem = useStore((s) => s.selectItem);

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
    ],
  );

  const scores = useMemo(
    () =>
      computeScores({
        furniture,
        walls,
        openings,
        roomMeta,
        priorities: { flowVsStorage, opennessVsCozy },
      }),
    [
      furniture,
      walls,
      openings,
      roomMeta,
      flowVsStorage,
      opennessVsCozy,
    ],
  );

  // Pre-compute fixability for every issue in one pass, so the render
  // loop doesn't re-run computeFix (which runs 2 full validations
  // internally). Keyed by issue id.
  const fixabilityById = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const issue of report.issues) {
      if (!issue.fixId) {
        map.set(issue.id, false);
        continue;
      }
      const r = computeFix({
        issue,
        furniture,
        walls,
        openings,
        roomMeta,
      });
      map.set(issue.id, !!r?.valid);
    }
    return map;
  }, [report.issues, furniture, walls, openings, roomMeta]);

  const handleApplyFix = (issue: Issue) => {
    const result = computeFix({ issue, furniture, walls, openings, roomMeta });
    if (!result || !result.valid) {
      toast.error("No safe auto-fix available for this issue");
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

  return (
    <div className="flex h-full flex-col">
      {/* Overall status */}
      <div
        className="border-b"
        style={{ padding: "12px 14px", borderColor: "#E8DDD0" }}
      >
        <StatusCard overall={report.overall} issueCount={report.issues.length} />
      </div>

      {/* Validation chips */}
      <div
        className="border-b"
        style={{ padding: "10px 14px", borderColor: "#E8DDD0" }}
      >
        <div
          style={{ fontSize: 10, color: "#ADA093", marginBottom: 6 }}
        >
          Checks
        </div>
        <div className="flex flex-wrap gap-1.5">
          {report.chips.map((chip) => (
            <Chip key={chip.label} chip={chip} />
          ))}
        </div>
      </div>

      {/* Issues list */}
      <div
        className="panel-scroll flex-1 overflow-y-auto"
        style={{ padding: "10px 14px" }}
      >
        <div
          style={{ fontSize: 10, color: "#ADA093", marginBottom: 6 }}
        >
          Issues{report.issues.length > 0 && ` (${report.issues.length})`}
        </div>
        {report.issues.length === 0 ? (
          <div
            className="flex items-center gap-2 rounded"
            style={{
              padding: "8px 10px",
              background: "#EEF9F0",
              border: "1px solid #CFE9D4",
              fontSize: 11,
              color: "#2F7A3D",
            }}
          >
            <CheckCircle2 className="h-3 w-3" />
            No problems found.
          </div>
        ) : (
          report.issues.map((issue) => (
            <IssueCard
              key={issue.id}
              issue={issue}
              onApplyFix={() => handleApplyFix(issue)}
              onSelectAffected={() => {
                if (issue.affectedItemIds[0]) {
                  selectItem(issue.affectedItemIds[0]);
                }
              }}
              canFix={fixabilityById.get(issue.id) ?? false}
            />
          ))
        )}

        {/* Score breakdown */}
        <div
          style={{
            fontSize: 10,
            color: "#ADA093",
            marginTop: 16,
            marginBottom: 6,
          }}
        >
          Score
          <span
            className="font-mono"
            style={{
              marginLeft: 8,
              color: "#e7551a",
              fontWeight: 600,
              fontSize: 13,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {scores.overall}
          </span>
          <span
            style={{
              marginLeft: 4,
              color: "#B9AA9B",
              fontSize: 10,
            }}
          >
            / 100
          </span>
        </div>
        {scores.dimensions.map((d) => (
          <ScoreRow key={d.key} dim={d} />
        ))}
      </div>
    </div>
  );
}

// ─── Subcomponents ────────────────────────────────────────────────────

function StatusCard({
  overall,
  issueCount,
}: {
  overall: "green" | "warning" | "blocked";
  issueCount: number;
}) {
  const map = {
    green: {
      icon: <CheckCircle2 className="h-4 w-4" style={{ color: "#2F7A3D" }} />,
      label: "All good",
      desc: "No issues detected.",
      bg: "#EEF9F0",
      border: "#CFE9D4",
    },
    warning: {
      icon: (
        <AlertTriangle className="h-4 w-4" style={{ color: "#B04A2A" }} />
      ),
      label: "Needs attention",
      desc: `${issueCount} issue${issueCount === 1 ? "" : "s"} to review.`,
      bg: "#FFF5ED",
      border: "#EAC7A4",
    },
    blocked: {
      icon: <XCircle className="h-4 w-4" style={{ color: "#c82828" }} />,
      label: "Blocked",
      desc: `${issueCount} blocking issue${
        issueCount === 1 ? "" : "s"
      } present.`,
      bg: "#FFF0F0",
      border: "#FFD0D0",
    },
  } as const;
  const m = map[overall];

  return (
    <div
      className="flex items-start gap-2 rounded"
      style={{
        padding: "10px 12px",
        background: m.bg,
        border: `1px solid ${m.border}`,
      }}
    >
      {m.icon}
      <div className="flex-1">
        <div style={{ fontSize: 12, fontWeight: 600, color: "#5C4A3A" }}>
          {m.label}
        </div>
        <div style={{ fontSize: 11, color: "#8F7F6E", marginTop: 1 }}>
          {m.desc}
        </div>
      </div>
    </div>
  );
}

function Chip({ chip }: { chip: ValidationChip }) {
  const color =
    chip.status === "ok"
      ? { bg: "#EEF9F0", border: "#CFE9D4", fg: "#2F7A3D" }
      : chip.status === "warning"
      ? { bg: "#FFF5ED", border: "#EAC7A4", fg: "#B04A2A" }
      : { bg: "#FFF0F0", border: "#FFD0D0", fg: "#c82828" };
  return (
    <div
      className="flex items-center gap-1 rounded"
      style={{
        padding: "2px 6px",
        background: color.bg,
        border: `1px solid ${color.border}`,
        color: color.fg,
        fontSize: 10,
        fontWeight: 500,
      }}
    >
      {chip.status === "ok" ? (
        <CheckCircle2 className="h-2.5 w-2.5" />
      ) : (
        <AlertTriangle className="h-2.5 w-2.5" />
      )}
      {chip.label}
    </div>
  );
}

function IssueCard({
  issue,
  canFix,
  onApplyFix,
  onSelectAffected,
}: {
  issue: Issue;
  canFix: boolean;
  onApplyFix: () => void;
  onSelectAffected: () => void;
}) {
  const sevColor =
    issue.severity === "blocked"
      ? { bg: "#FFF0F0", border: "#FFD0D0", tag: "#c82828" }
      : issue.severity === "warning"
      ? { bg: "#FFF5ED", border: "#EAC7A4", tag: "#B04A2A" }
      : { bg: "#F5ECE2", border: "#E8DDD0", tag: "#8F7F6E" };

  return (
    <div
      className="mb-1.5 rounded"
      style={{
        padding: "8px 10px",
        background: sevColor.bg,
        border: `1px solid ${sevColor.border}`,
      }}
    >
      <div
        className="mb-1 flex items-center gap-1.5"
        style={{ fontSize: 10 }}
      >
        <span
          style={{
            color: sevColor.tag,
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.04em",
          }}
        >
          {issue.severity}
        </span>
        <span style={{ color: "#5C4A3A", fontWeight: 600 }}>
          {issue.title}
        </span>
      </div>
      <div
        style={{
          fontSize: 11,
          color: "#5C4A3A",
          lineHeight: 1.45,
          marginBottom: 6,
        }}
      >
        {issue.description}
      </div>
      <div className="flex items-center gap-1.5">
        {issue.affectedItemIds.length > 0 && (
          <button
            onClick={onSelectAffected}
            className="no-focus-ring flex items-center gap-1 rounded"
            style={{
              padding: "3px 6px",
              fontSize: 10,
              fontWeight: 500,
              color: "#5C4A3A",
              background: "transparent",
              border: "1px solid #E8DDD0",
              cursor: "pointer",
            }}
            title="Select the affected item"
          >
            <Info className="h-2.5 w-2.5" />
            Select
          </button>
        )}
        {issue.fixId && (
          <button
            onClick={onApplyFix}
            disabled={!canFix}
            className="no-focus-ring flex items-center gap-1 rounded transition"
            style={{
              padding: "3px 8px",
              fontSize: 10,
              fontWeight: 500,
              color: canFix ? "#FDF8F3" : "#ADA093",
              background: canFix ? "#e7551a" : "#F5ECE2",
              border: `1px solid ${canFix ? "#e7551a" : "#E8DDD0"}`,
              cursor: canFix ? "pointer" : "not-allowed",
            }}
            title={
              canFix
                ? "Apply automatic fix"
                : "No safe auto-fix available"
            }
          >
            <Wrench className="h-2.5 w-2.5" />
            {canFix ? "Apply fix" : "No auto-fix"}
          </button>
        )}
      </div>
    </div>
  );
}

function ScoreRow({ dim }: { dim: ReturnType<typeof computeScores>["dimensions"][number] }) {
  const opacity = dim.active ? 1 : 0.4;
  return (
    <div style={{ padding: "4px 0", opacity }}>
      <div className="flex items-baseline justify-between">
        <span style={{ fontSize: 11, color: "#5C4A3A" }}>{dim.label}</span>
        <span
          className="font-mono"
          style={{
            fontSize: 11,
            color: dim.active ? "#5C4A3A" : "#ADA093",
            fontVariantNumeric: "tabular-nums",
            fontWeight: dim.active ? 500 : 400,
          }}
        >
          {dim.active ? dim.score : "–"}
        </span>
      </div>
      <div
        style={{
          height: 4,
          marginTop: 3,
          background: "#F5ECE2",
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: dim.active ? `${dim.score}%` : 0,
            background: scoreColor(dim.score),
            transition: "width 0.3s ease",
          }}
        />
      </div>
      <div
        style={{ fontSize: 9, color: "#ADA093", marginTop: 2 }}
        title={dim.detail}
      >
        {dim.detail}
      </div>
    </div>
  );
}

function scoreColor(score: number): string {
  if (score >= 75) return "#2F7A3D"; // green
  if (score >= 50) return "#e7551a"; // brand orange
  if (score >= 25) return "#B04A2A"; // darker orange
  return "#c82828"; // red
}
