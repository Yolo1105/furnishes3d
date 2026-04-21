/**
 * BudgetBasketView — center panel for the Budget tab.
 *
 * Two states:
 *   - Empty: welcome copy + hint to configure + run
 *   - Solved: basket rows, total, status chip, notes, send-to-arrange
 *
 * The basket shows CATEGORY × STYLE × PRICE bars since the dataset
 * has no names/images. Reads as a shopping-list-in-progress rather
 * than a polished product grid.
 */

"use client";

import { ArrowRight, Check, AlertTriangle, Info } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/studio-ui";
import type { BudgetBasket } from "@/lib/studio/studio-types";

type Props = {
  basket: BudgetBasket | null;
  loading: boolean;
  onSendToArrange?: () => void;
};

export function BudgetBasketView({
  basket,
  loading,
  onSendToArrange,
}: Props) {
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <span className="font-body text-muted-foreground text-xs italic">
          Running solver…
        </span>
      </div>
    );
  }

  if (!basket) {
    return (
      <div className="flex h-full items-center justify-center px-6">
        <div className="font-body text-muted-foreground max-w-sm text-center text-xs">
          Pick a style, set a budget, and choose the required pieces.
          <br />
          Then hit <span className="font-ui text-foreground not-italic font-medium">Find furniture</span>{" "}
          to see a basket optimized under your budget.
        </div>
      </div>
    );
  }

  const progressPct = Math.min(100, (basket.total / basket.budget) * 100);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Totals band */}
      <div className="border-border bg-card shrink-0 border-b px-6 py-4">
        <div className="flex items-baseline justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-foreground text-3xl font-semibold tabular-nums">
              ${basket.total.toLocaleString()}
            </span>
            <span className="font-body text-muted-foreground text-sm tabular-nums">
              / ${basket.budget.toLocaleString()}
            </span>
          </div>
          <StatusChip status={basket.status} />
        </div>

        <div className="mt-2">
          <div className="bg-muted h-1 w-full overflow-hidden">
            <div
              className="bg-accent h-full transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="font-body text-muted-foreground mt-1.5 flex justify-between text-[11px]">
            <span>{basket.basket.length} pieces picked</span>
            <span className="tabular-nums">
              {basket.remaining >= 0
                ? `$${basket.remaining.toLocaleString()} remaining`
                : `$${(-basket.remaining).toLocaleString()} over`}
            </span>
          </div>
        </div>
      </div>

      {/* Basket list */}
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {basket.basket.length === 0 ? (
          <p className="font-body text-muted-foreground italic text-xs">
            Solver returned no items — try a larger budget or different style.
          </p>
        ) : (
          <ul className="divide-border divide-y">
            {basket.basket.map((item, i) => (
              <li key={i} className="flex items-center gap-3 py-2.5">
                <span className="font-ui bg-muted text-muted-foreground border-border flex h-8 w-8 shrink-0 items-center justify-center border text-[10px] tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>

                <div className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="font-ui text-foreground text-sm font-medium capitalize">
                    {item.category.replace(/s$/, "")}
                  </span>
                  <span className="font-body text-muted-foreground text-[11px]">
                    · {item.style}
                  </span>
                </div>

                <span className="font-ui text-foreground shrink-0 text-sm font-medium tabular-nums">
                  ${item.price}
                </span>
              </li>
            ))}
          </ul>
        )}

        {/* Missing */}
        {basket.missing_categories.length > 0 && (
          <div className="border-destructive/30 bg-destructive/5 text-destructive mt-4 flex items-start gap-2 border px-3 py-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div className="font-body text-[11px]">
              <span className="font-ui font-medium">
                Couldn&apos;t fit required pieces:
              </span>{" "}
              {basket.missing_categories.join(", ")}.<br />
              Try a larger budget or a different style.
            </div>
          </div>
        )}

        {/* Notes */}
        {basket.notes.length > 0 && (
          <div className="border-border text-muted-foreground mt-4 flex items-start gap-2 border-l-2 pl-3">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <ul className="font-body text-[11px]">
              {basket.notes.map((n, i) => (
                <li key={i} className="py-0.5">
                  {n}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Action strip */}
      {basket.basket.length > 0 && onSendToArrange && (
        <div className="border-border bg-card shrink-0 border-t px-6 py-3">
          <div className="flex items-center justify-between gap-4">
            <p className="font-body text-muted-foreground text-[11px]">
              Seed the Arrange tab with placeholders for each pick.
              Generate real 3D models for them later in the Pieces tab.
            </p>
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={onSendToArrange}
              className="font-ui rounded-none shrink-0 px-3 text-[11px]"
            >
              Send basket to Arrange
              <ArrowRight className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusChip({ status }: { status: BudgetBasket["status"] }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={cn(
        "font-ui inline-flex items-center gap-1 border px-2 py-0.5 text-[10px] uppercase tracking-wider",
        meta.cls
      )}
    >
      {meta.icon}
      {status}
    </span>
  );
}

const STATUS_META: Record<
  BudgetBasket["status"],
  { cls: string; icon: React.ReactNode }
> = {
  optimal: {
    cls: "border-accent text-accent bg-[var(--fur-accent-light)]",
    icon: <Check className="h-3 w-3" />,
  },
  greedy: {
    cls: "border-border text-muted-foreground bg-muted/40",
    icon: <Info className="h-3 w-3" />,
  },
  partial: {
    cls: "border-border text-muted-foreground bg-muted/40",
    icon: <AlertTriangle className="h-3 w-3" />,
  },
  infeasible: {
    cls: "border-destructive/40 text-destructive bg-destructive/5",
    icon: <AlertTriangle className="h-3 w-3" />,
  },
};
