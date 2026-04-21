"use client";

import { AlertTriangle } from "lucide-react";
import type { ScoredCandidate } from "@/lib/store/arrangements-slice";

export function OptionCard({
  candidate,
  selected,
  onClick,
}: {
  candidate: ScoredCandidate;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="no-focus-ring w-full rounded transition text-left"
      style={{
        padding: "10px 12px",
        marginBottom: 6,
        background: selected ? "#FFF5ED" : "#FFFFFF",
        border: `1px solid ${selected ? "#e7551a" : "#E8DDD0"}`,
        cursor: "pointer",
      }}
    >
      {/* Top line: name + score */}
      <div
        className="flex items-baseline justify-between"
        style={{ marginBottom: 6 }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: selected ? "#e7551a" : "#5C4A3A",
          }}
        >
          {candidate.name}
        </span>
        <span
          className="font-mono"
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: scoreColor(candidate.overallScore),
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {candidate.overallScore}
        </span>
      </div>

      {/* Rationale */}
      <div
        style={{
          fontSize: 11,
          color: "#8F7F6E",
          lineHeight: 1.45,
          marginBottom: 6,
        }}
      >
        {candidate.rationale}
      </div>

      {/* Tags + warnings */}
      <div className="flex flex-wrap items-center gap-1">
        {candidate.tags.map((tag) => (
          <span
            key={tag}
            className="rounded"
            style={{
              padding: "1px 6px",
              fontSize: 9,
              fontWeight: 500,
              color: "#5C4A3A",
              background: "#F5ECE2",
              border: "1px solid #E8DDD0",
            }}
          >
            {tag}
          </span>
        ))}
        {candidate.warningCount > 0 && (
          <span
            className="flex items-center gap-1 rounded"
            style={{
              padding: "1px 6px",
              fontSize: 9,
              fontWeight: 500,
              color: "#B04A2A",
              background: "#FFF5ED",
              border: "1px solid #EAC7A4",
            }}
          >
            <AlertTriangle className="h-2.5 w-2.5" />
            {candidate.warningCount} warning
            {candidate.warningCount === 1 ? "" : "s"}
          </span>
        )}
      </div>
    </button>
  );
}

function scoreColor(score: number): string {
  if (score >= 75) return "#2F7A3D";
  if (score >= 50) return "#e7551a";
  if (score >= 25) return "#B04A2A";
  return "#c82828";
}
