"use client";

/**
 * Shared loading + empty state primitives — used across all 5 routes
 * so the app feels consistent when data is loading or nothing is selected.
 *
 * All use the cream palette defaults but resolve via CSS variables, so
 * inside .director-studio-scope they automatically pick up Studio's
 * slightly richer tokens.
 */

import React from "react";

// ─── Loading ───────────────────────────────────────────────────────────

export interface LoadingStateProps {
  /** Short label above the spinner, e.g. "Loading scene…" */
  label?: string;
  /** Sub-label (optional, one line) */
  sublabel?: string;
  /** Center in parent container (default) or use inline size */
  size?: "full" | "inline";
}

export function LoadingState({
  label = "Loading…",
  sublabel,
  size = "full",
}: LoadingStateProps) {
  const container =
    size === "full"
      ? "flex h-full w-full items-center justify-center"
      : "flex items-center gap-2";

  return (
    <div
      className={container}
      style={{ color: "var(--muted-foreground, #8A7461)" }}
    >
      <Spinner />
      <div className={size === "full" ? "ml-3 flex flex-col" : "flex flex-col"}>
        <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
        {sublabel && (
          <span style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

function Spinner() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      style={{ animation: "spin 1s linear infinite" }}
      aria-hidden
    >
      <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
      <path d="M12.5 7a5.5 5.5 0 0 0-5.5-5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <style>{`@keyframes spin { from { transform: rotate(0); } to { transform: rotate(360deg); } }`}</style>
    </svg>
  );
}

// ─── Empty ─────────────────────────────────────────────────────────────

export interface EmptyStateProps {
  /** Short 2-5 word title */
  title: string;
  /** 1-2 sentences explaining what the user should do */
  description?: string;
  /** Optional CTA (call-to-action) button */
  action?: {
    label: string;
    onClick: () => void;
  };
  /** Optional secondary action link */
  secondaryAction?: {
    label: string;
    href: string;
  };
  /** Optional decoration icon (Lucide component) */
  icon?: React.ReactNode;
}

export function EmptyState({
  title,
  description,
  action,
  secondaryAction,
  icon,
}: EmptyStateProps) {
  return (
    <div
      className="flex h-full w-full items-center justify-center p-6"
      style={{ color: "var(--foreground, #5C4A3A)" }}
    >
      <div
        className="flex max-w-sm flex-col items-center gap-3 text-center"
        style={{
          background: "var(--card, #FFFFFF)",
          border: "1px solid var(--border, #E8DDD0)",
          borderRadius: "var(--radius, 6px)",
          padding: 20,
          boxShadow: "0 1px 2px rgba(92,74,58,0.04)",
        }}
      >
        {icon && (
          <div
            style={{
              color: "var(--muted-foreground, #8A7461)",
              marginBottom: 2,
            }}
          >
            {icon}
          </div>
        )}
        <div
          style={{ fontSize: 13, fontWeight: 500 }}
        >
          {title}
        </div>
        {description && (
          <div
            style={{
              fontSize: 11,
              color: "var(--muted-foreground, #8A7461)",
              lineHeight: 1.5,
            }}
          >
            {description}
          </div>
        )}
        {(action || secondaryAction) && (
          <div className="mt-1 flex items-center gap-2">
            {action && (
              <button
                type="button"
                onClick={action.onClick}
                className="rounded px-3 py-1.5 text-xs font-medium"
                style={{
                  background: "var(--accent, #C4915A)",
                  color: "var(--accent-foreground, #FDF8F3)",
                }}
              >
                {action.label}
              </button>
            )}
            {secondaryAction && (
              <a
                href={secondaryAction.href}
                className="rounded border px-3 py-1.5 text-xs font-medium"
                style={{
                  borderColor: "var(--border, #E8DDD0)",
                  color: "var(--foreground, #5C4A3A)",
                }}
              >
                {secondaryAction.label}
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
