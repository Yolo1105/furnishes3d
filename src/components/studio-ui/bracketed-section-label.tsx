/**
 * Accent brackets + primary label — "[ LABEL ]".
 *
 * The Furnishes signature device. Used in Header, PageHeader, About sections.
 * Ported from furnishes_prod/components/site/BracketedSectionLabel.tsx.
 */

import * as React from "react";

type BracketedSectionLabelProps = {
  label: string;
  labelClassName?: string;
  size?: "default" | "compact";
};

export function BracketedSectionLabel({
  label,
  labelClassName,
  size = "default",
}: BracketedSectionLabelProps) {
  const textSize =
    size === "compact" ? "text-sm md:text-base" : "text-lg md:text-xl";
  const bracketScale = size === "compact" ? "text-[1.14em]" : "text-[1.16em]";

  return (
    <span className={`font-sans font-normal tracking-[0.02em] ${textSize}`}>
      <span
        className={`inline-block ${bracketScale} leading-none text-[var(--color-accent)]`}
      >
        [
      </span>
      <span
        className={`px-[0.38em] text-[var(--color-primary)] ${labelClassName ?? ""}`.trim()}
      >
        {label}
      </span>
      <span
        className={`inline-block ${bracketScale} leading-none text-[var(--color-accent)]`}
      >
        ]
      </span>
    </span>
  );
}
