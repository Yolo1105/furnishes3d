/**
 * CompareReport — displays the LayoutComparator output from /api/compare.
 *
 * Shown after the user clicks "Compare all" on the Variants grid. Renders:
 *   - Score ranking across variants
 *   - Pairwise differences (which pieces moved between A/B/C)
 *   - Recommendations from v2's comparator
 *
 * The report shape is whatever v2's LayoutComparator returns — v2's
 * research code. We render it as a pretty-printed tree with the most
 * likely-useful keys surfaced first (scores, ranking, differences).
 */

"use client";

import { useMemo } from "react";
import { Trophy, GitCompare, Info } from "lucide-react";
import { StudioSectionLabel } from "@/components/studio-ui";

type Props = {
  report: Record<string, unknown>;
  onDismiss: () => void;
};

// Keys v2's LayoutComparator typically produces; render these first/prettily.
const PRIORITY_KEYS = [
  "scores",
  "ranking",
  "best_layout",
  "differences",
  "recommendations",
];

export function CompareReport({ report, onDismiss }: Props) {
  const { priorityEntries, otherEntries } = useMemo(() => {
    const priority: Array<[string, unknown]> = [];
    const other: Array<[string, unknown]> = [];
    for (const key of PRIORITY_KEYS) {
      if (key in report) priority.push([key, report[key]]);
    }
    for (const [k, v] of Object.entries(report)) {
      if (!PRIORITY_KEYS.includes(k)) other.push([k, v]);
    }
    return { priorityEntries: priority, otherEntries: other };
  }, [report]);

  if (Object.keys(report).length === 0) {
    return (
      <div className="border-border bg-muted/20 flex items-center gap-2 border-b px-3 py-2">
        <Info className="text-muted-foreground h-3.5 w-3.5" />
        <span className="font-body text-muted-foreground text-[11px]">
          Comparator returned an empty report.
        </span>
        <button
          onClick={onDismiss}
          className="font-ui text-muted-foreground hover:text-foreground ml-auto text-[9px] uppercase tracking-wider"
        >
          Close
        </button>
      </div>
    );
  }

  return (
    <div className="border-border bg-card flex flex-col gap-2 border-b px-3 py-3">
      <div className="flex items-center justify-between">
        <StudioSectionLabel meta="side-by-side">
          <span className="inline-flex items-center gap-1">
            <GitCompare className="h-2.5 w-2.5" />
            Comparison
          </span>
        </StudioSectionLabel>
        <button
          onClick={onDismiss}
          aria-label="Close comparison"
          className="font-ui text-muted-foreground hover:text-foreground text-[10px] uppercase tracking-wider"
        >
          ×
        </button>
      </div>

      <div className="flex flex-col gap-2">
        {priorityEntries.map(([key, value]) => (
          <ReportSection key={key} keyName={key} value={value} highlighted />
        ))}
        {otherEntries.map(([key, value]) => (
          <ReportSection key={key} keyName={key} value={value} />
        ))}
      </div>
    </div>
  );
}

// ======================================================================
// Report section — pretty-prints one key/value pair
// ======================================================================

function ReportSection({
  keyName,
  value,
  highlighted = false,
}: {
  keyName: string;
  value: unknown;
  highlighted?: boolean;
}) {
  const label = keyName.replace(/_/g, " ");
  const isBestLayout = keyName === "best_layout";

  return (
    <div
      className={
        highlighted
          ? "border-border bg-muted/30 border px-2 py-1.5"
          : "border-border/50 border-l-2 pl-2"
      }
    >
      <div className="flex items-center gap-1.5">
        {isBestLayout && <Trophy className="text-accent h-3 w-3" />}
        <span className="font-ui text-foreground text-[10px] uppercase tracking-wider">
          {label}
        </span>
      </div>
      <div className="font-body mt-0.5 text-[11px]">
        {renderValue(value)}
      </div>
    </div>
  );
}

function renderValue(value: unknown): React.ReactNode {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground italic">—</span>;
  }
  if (typeof value === "string") {
    return <span className="text-foreground">{value}</span>;
  }
  if (typeof value === "number") {
    return (
      <span className="text-foreground tabular-nums">
        {Number.isInteger(value) ? value : value.toFixed(2)}
      </span>
    );
  }
  if (typeof value === "boolean") {
    return (
      <span className={value ? "text-accent" : "text-muted-foreground"}>
        {value ? "yes" : "no"}
      </span>
    );
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-muted-foreground italic">empty</span>;
    return (
      <ol className="list-decimal pl-4">
        {value.slice(0, 10).map((item, i) => (
          <li key={i} className="text-foreground/80">
            {renderValue(item)}
          </li>
        ))}
        {value.length > 10 && (
          <li className="text-muted-foreground italic">
            +{value.length - 10} more
          </li>
        )}
      </ol>
    );
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 20);
    return (
      <div className="flex flex-col gap-0.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-baseline gap-1.5">
            <span className="text-muted-foreground shrink-0">{k}:</span>
            <span className="min-w-0 flex-1 truncate">{renderValue(v)}</span>
          </div>
        ))}
      </div>
    );
  }
  return <span>{String(value)}</span>;
}
