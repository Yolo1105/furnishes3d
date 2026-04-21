/**
 * ModelPickerGrid — 2×2 grid of mesh-model selectors.
 * Mirrors furnishes_prod Generate tab's model picker.
 */

"use client";

import { cn } from "@/lib/utils/cn";
import {
  MESH_MODEL_META,
  MESH_MODEL_ORDER,
  type MeshModelId,
} from "@/lib/studio/studio-types";

type Props = {
  selected: Set<MeshModelId>;
  onToggle: (m: MeshModelId) => void;
  disabled?: boolean;
};

export function ModelPickerGrid({ selected, onToggle, disabled }: Props) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {MESH_MODEL_ORDER.map((m) => {
        const active = selected.has(m);
        const meta = MESH_MODEL_META[m];
        return (
          <button
            key={m}
            type="button"
            onClick={() => !disabled && onToggle(m)}
            disabled={disabled}
            className={cn(
              "border flex flex-col items-start gap-0.5 px-2 py-2 text-left transition-colors",
              active
                ? "border-accent bg-[var(--fur-accent-light)] text-foreground"
                : "border-border bg-muted/40 text-muted-foreground hover:text-foreground hover:border-accent/40",
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            <div className="flex w-full items-baseline justify-between gap-1">
              <span className="font-ui text-xs font-medium">{meta.name}</span>
              <span
                className={cn(
                  "font-ui text-[8px] uppercase tracking-wider",
                  active ? "text-accent" : "text-muted-foreground"
                )}
              >
                {meta.tag}
              </span>
            </div>
            <span className="font-body text-[10px]">{meta.meta}</span>
          </button>
        );
      })}
    </div>
  );
}
