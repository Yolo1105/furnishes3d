/**
 * Input — ported from furnishes_prod. Zero radius, 36px height.
 */

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "border-border bg-input text-foreground font-body placeholder:text-muted-foreground/70 focus-visible:ring-ring focus-visible:ring-offset-background flex h-9 w-full rounded-none border px-2 py-1.5 text-sm transition-[box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
