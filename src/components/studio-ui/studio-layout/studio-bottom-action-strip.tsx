/**
 * Bottom action strip — persistent bar below the canvas for results / CTAs.
 * Ported from furnishes_prod.
 */

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export type StudioBottomActionStripProps = React.HTMLAttributes<HTMLDivElement>;

export function StudioBottomActionStrip({
  className,
  ...props
}: StudioBottomActionStripProps) {
  return (
    <div
      className={cn(
        "border-border bg-card border-t px-3 py-2 md:px-4",
        className
      )}
      {...props}
    />
  );
}
