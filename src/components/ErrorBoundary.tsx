"use client";

import React from "react";
import { log } from "@/lib/debug";

interface Props {
  children: React.ReactNode;
  name?: string;
  fallback?: (error: Error, reset: () => void) => React.ReactNode;
}
interface State { error: Error | null }

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    log.error(`[ErrorBoundary:${this.props.name ?? "unnamed"}]`, error, info);
  }
  reset = () => this.setState({ error: null });
  render() {
    if (this.state.error) {
      if (this.props.fallback) return this.props.fallback(this.state.error, this.reset);
      return (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-3 p-6"
          style={{ background: "#FDF8F3", color: "#5C4A3A" }}
        >
          <div style={{ fontSize: 14, fontWeight: 500 }}>Something went wrong</div>
          <div style={{ fontSize: 11, color: "#ADA093", maxWidth: 360, textAlign: "center" }}>
            {this.state.error.message || "An unexpected error occurred."}
          </div>
          <button
            onClick={this.reset}
            className="no-focus-ring rounded px-3 py-1.5"
            style={{ background: "transparent", border: "1px solid #e7551a", color: "#e7551a", fontSize: 11, cursor: "pointer" }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
