// Issue taxonomy for the planner's Health tab.
//
// Every validation rule that can flag a problem produces Issue objects.
// Each Issue carries a severity (which decides the overall status), a
// human-readable title and description, the affected item IDs (so
// clicking the issue can select the problem item), and an optional
// fixId that maps into the fixes registry.
//
// Severity levels follow the mock:
//   blocked — the layout is broken and must be fixed
//   warning — the layout works but violates a best practice
//   info    — purely informational, never pulls down status

export type IssueSeverity = "blocked" | "warning" | "info";

export type IssueKind =
  | "overlap"
  | "door-swing-blocked"
  | "walkability-low"
  | "narrow-walkway"
  | "too-close-to-wall";

export interface Issue {
  id: string; // unique per (kind + affected ids) so React can key stably
  kind: IssueKind;
  severity: IssueSeverity;
  title: string;
  description: string;
  affectedItemIds: string[];
  /** Registered fix routine id, if this issue is auto-fixable. */
  fixId?: string;
}

export interface ValidationChip {
  label: string;
  status: "ok" | "warning" | "blocked";
}

export interface ValidationReport {
  overall: "green" | "warning" | "blocked";
  chips: ValidationChip[];
  issues: Issue[];
}

/** Roll up issue severities into the overall status. */
export function deriveOverall(
  issues: Issue[],
): ValidationReport["overall"] {
  if (issues.some((i) => i.severity === "blocked")) return "blocked";
  if (issues.some((i) => i.severity === "warning")) return "warning";
  return "green";
}
