"use client";

/**
 * RouteErrorBoundary — wraps each route's top-level content with a
 * friendly fallback. If anything throws inside this boundary, the user
 * sees a clear recovery UI instead of a white screen.
 *
 * The fallback:
 * - Names the route that failed (helps debugging)
 * - Shows the error message (useful in dev; harmless in prod)
 * - Offers "Reload page" and "Go home" options
 * - Stays in the cream aesthetic so it doesn't feel jarring
 */

import React from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";

interface Props {
  routeName: string;
  children: React.ReactNode;
}

export function RouteErrorBoundary({ routeName, children }: Props) {
  return (
    <ErrorBoundary
      name={`route:${routeName}`}
      fallback={(error, reset) => (
        <div
          className="flex h-full w-full items-center justify-center p-6"
          style={{ background: "#FDF8F3", color: "#5C4A3A" }}
        >
          <div
            className="flex max-w-md flex-col gap-3 text-center"
            style={{
              background: "white",
              border: "1px solid #E8DDD0",
              borderRadius: 6,
              padding: 24,
              boxShadow: "0 1px 2px rgba(92,74,58,0.04)",
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              Something broke on {routeName}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "#8A7461",
                fontFamily: "ui-monospace, monospace",
                background: "#F5EDE1",
                padding: "6px 10px",
                borderRadius: 4,
                textAlign: "left",
                maxHeight: 120,
                overflow: "auto",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
              }}
            >
              {error.message || String(error)}
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={reset}
                className="rounded border px-3 py-1.5 text-xs font-medium"
                style={{
                  borderColor: "#C4915A",
                  color: "#5C4A3A",
                  background: "white",
                }}
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded px-3 py-1.5 text-xs font-medium"
                style={{
                  background: "#C4915A",
                  color: "#FDF8F3",
                }}
              >
                Reload page
              </button>
              <a
                href="/"
                className="rounded border px-3 py-1.5 text-xs font-medium"
                style={{
                  borderColor: "#E8DDD0",
                  color: "#5C4A3A",
                }}
              >
                Home
              </a>
            </div>
          </div>
        </div>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
