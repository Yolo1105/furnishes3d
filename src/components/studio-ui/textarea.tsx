/**
 * Textarea — zero-radius, matches furnishes_prod Input styling.
 */

import * as React from "react";
import { cn } from "@/lib/utils/cn";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        className={cn(
          "border-border bg-input text-foreground font-body placeholder:text-muted-foreground/70 focus-visible:ring-ring focus-visible:ring-offset-background flex min-h-[72px] w-full resize-none rounded-none border px-2 py-1.5 text-sm transition-[box-shadow] outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        {...props}
      />
    );
  }
);
Textarea.displayName = "Textarea";

export { Textarea };
