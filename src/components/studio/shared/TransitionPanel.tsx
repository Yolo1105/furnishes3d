/**
 * TransitionPanel — convert current room to a different purpose.
 *
 * Shows a "from → to" purpose picker and fetches keep/remove/add lists
 * from /api/transition/plan. Example: current room is a bedroom, user
 * picks "office" → shows which pieces to keep, which to remove, which
 * to add.
 *
 * Non-destructive — shows the plan, lets the user decide whether to apply.
 */

"use client";

import { useCallback, useState } from "react";
import { ArrowRight, Loader2, Check, Minus, Plus } from "lucide-react";
import { StudioSectionLabel } from "@/components/studio-ui";
import { cn } from "@/lib/utils/cn";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

type Props = {
  scene: AssembledScene;
};

type TransitionPlan = {
  from_purpose: string;
  to_purpose: string;
  items_to_keep?: Array<Record<string, unknown>>;
  items_to_remove?: string[];
  items_to_add?: Array<Record<string, unknown>>;
  recommendation?: string;
};

// v2's purpose_templates.yaml defines these purposes
const PURPOSES = [
  "bedroom",
  "living_room",
  "office",
  "dining_room",
  "studio",
] as const;

type Purpose = (typeof PURPOSES)[number];

export function TransitionPanel({ scene }: Props) {
  const [fromPurpose, setFromPurpose] = useState<Purpose>("bedroom");
  const [toPurpose, setToPurpose] = useState<Purpose>("office");
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<TransitionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  const planTransition = useCallback(async () => {
    setLoading(true);
    setError(null);
    setPlan(null);
    try {
      const res = await fetch("/api/director/transition/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scene,
          from_purpose: fromPurpose,
          to_purpose: toPurpose,
        }),
      });
      const data = (await res.json()) as {
        available?: boolean;
        plan?: TransitionPlan;
        error?: string;
      };
      if (!res.ok || !data.available) {
        setError(data.error ?? `Request failed (${res.status})`);
        return;
      }
      setPlan(data.plan ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to plan transition");
    } finally {
      setLoading(false);
    }
  }, [scene, fromPurpose, toPurpose]);

  return (
    <div className="border-border flex flex-col gap-2 border-b px-3 py-3">
      <StudioSectionLabel meta="multi-purpose" title="Convert the room to a different purpose (bedroom → office, living → dining). The solver replans which furniture to keep, move, or swap.">Transition</StudioSectionLabel>
      <p className="font-body text-muted-foreground text-[10px] italic leading-tight">
        Convert this room to a different purpose. Shows keep / remove / add lists.
      </p>

      {/* Purpose pickers */}
      <div className="flex items-center gap-1.5">
        <PurposeSelect value={fromPurpose} onChange={setFromPurpose} />
        <ArrowRight className="text-muted-foreground h-3 w-3 shrink-0" />
        <PurposeSelect value={toPurpose} onChange={setToPurpose} />
      </div>

      <button
        type="button"
        onClick={planTransition}
        disabled={loading || fromPurpose === toPurpose}
        className={cn(
          "font-ui border px-2 py-1 text-[10px] uppercase tracking-wider transition-colors",
          loading
            ? "border-border bg-muted text-muted-foreground cursor-wait"
            : fromPurpose === toPurpose
              ? "border-border/50 text-muted-foreground/50 cursor-not-allowed"
              : "border-accent hover:bg-accent/10 text-accent"
        )}
      >
        {loading ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
            Planning…
          </span>
        ) : (
          "Plan conversion"
        )}
      </button>

      {error && (
        <p className="font-body text-destructive text-[10px] italic">
          {error}
        </p>
      )}

      {plan && <PlanDisplay plan={plan} />}
    </div>
  );
}

// ======================================================================

function PurposeSelect({
  value,
  onChange,
}: {
  value: Purpose;
  onChange: (p: Purpose) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Purpose)}
      className="font-body border-border bg-card hover:border-accent focus:border-accent flex-1 border px-1.5 py-0.5 text-[10px] outline-none"
    >
      {PURPOSES.map((p) => (
        <option key={p} value={p}>
          {p.replace(/_/g, " ")}
        </option>
      ))}
    </select>
  );
}

function PlanDisplay({ plan }: { plan: TransitionPlan }) {
  const keepCount = plan.items_to_keep?.length ?? 0;
  const removeCount = plan.items_to_remove?.length ?? 0;
  const addCount = plan.items_to_add?.length ?? 0;

  return (
    <div className="border-border bg-muted/20 mt-1 flex flex-col gap-1 border px-2 py-1.5">
      <div className="grid grid-cols-3 gap-2 text-center">
        <PlanCell icon={<Check className="h-3 w-3" />} count={keepCount} label="keep" color="text-foreground" />
        <PlanCell icon={<Minus className="h-3 w-3" />} count={removeCount} label="remove" color="text-destructive" />
        <PlanCell icon={<Plus className="h-3 w-3" />} count={addCount} label="add" color="text-accent" />
      </div>

      {plan.items_to_remove && plan.items_to_remove.length > 0 && (
        <div className="border-border/50 border-t pt-1">
          <p className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
            Remove
          </p>
          <p className="font-body text-foreground/80 text-[10px]">
            {plan.items_to_remove.slice(0, 5).join(", ")}
            {plan.items_to_remove.length > 5 && ` +${plan.items_to_remove.length - 5}`}
          </p>
        </div>
      )}

      {plan.items_to_add && plan.items_to_add.length > 0 && (
        <div className="border-border/50 border-t pt-1">
          <p className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
            Add
          </p>
          <p className="font-body text-foreground/80 text-[10px]">
            {plan.items_to_add
              .map((item) => (typeof item === "object" && item ? String(item.type ?? item.category ?? "piece") : ""))
              .filter(Boolean)
              .slice(0, 5)
              .join(", ")}
          </p>
        </div>
      )}

      {plan.recommendation && (
        <p className="font-body text-muted-foreground border-border/50 mt-1 border-t pt-1 text-[10px] italic">
          {plan.recommendation}
        </p>
      )}
    </div>
  );
}

function PlanCell({
  icon,
  count,
  label,
  color,
}: {
  icon: React.ReactNode;
  count: number;
  label: string;
  color: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-0.5", color)}>
      {icon}
      <span className="font-ui text-[14px] font-medium tabular-nums">{count}</span>
      <span className="font-ui text-muted-foreground text-[8px] uppercase tracking-wider">
        {label}
      </span>
    </div>
  );
}
