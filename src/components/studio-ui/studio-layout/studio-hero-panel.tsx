/**
 * Main canvas / preview column: token-driven, zero-radius, architectural slab.
 * Ported from furnishes_prod.
 */

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export type StudioHeroPanelProps = React.HTMLAttributes<HTMLElement>;

export function StudioHeroPanel({ className, ...props }: StudioHeroPanelProps) {
  return (
    <section
      className={cn(
        "bg-card flex min-h-0 min-w-0 flex-1 flex-col",
        className
      )}
      {...props}
    />
  );
}
