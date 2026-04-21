/**
 * Root row for Eva Studio tools: left rail | hero.
 *
 * Ported from furnishes_prod/components/ui/studio-layout/studio-workspace-shell.tsx.
 * Keep this file structurally compatible so components can be shared freely
 * between the two products.
 */

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export type StudioWorkspaceShellProps = React.HTMLAttributes<HTMLDivElement>;

export function StudioWorkspaceShell({
  className,
  ...props
}: StudioWorkspaceShellProps) {
  return (
    <div
      className={cn(
        // Solid warm surface so background/grid doesn't bleed through
        // semi-transparent panels
        "eva-studio bg-background text-foreground flex h-full min-h-0 min-w-0 flex-col md:flex-row",
        className
      )}
      {...props}
    />
  );
}
