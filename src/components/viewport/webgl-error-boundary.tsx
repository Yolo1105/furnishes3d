"use client";

import React from "react";
import { log } from "@/lib/debug";

interface Props { children: React.ReactNode }
interface State { contextLost: boolean; renderError: Error | null }

export class WebGLErrorBoundary extends React.Component<Props, State> {
  private rootEl: HTMLDivElement | null = null;
  private boundOnLost = (e: Event) => this.handleContextLost(e);

  constructor(props: Props) {
    super(props);
    this.state = { contextLost: false, renderError: null };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { renderError: error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    log.error("[WebGLErrorBoundary] render error", error, info);
  }

  componentDidMount() {
    queueMicrotask(() => this.attachListener());
  }

  componentDidUpdate() {
    if (!this.state.contextLost && !this.state.renderError) {
      this.attachListener();
    }
  }

  componentWillUnmount() {
    this.detachListener();
  }

  private attachListener() {
    if (!this.rootEl) return;
    const canvas = this.rootEl.querySelector("canvas");
    if (!canvas) return;
    canvas.removeEventListener("webglcontextlost", this.boundOnLost);
    canvas.addEventListener("webglcontextlost", this.boundOnLost, { passive: true });
  }

  private detachListener() {
    if (!this.rootEl) return;
    const canvas = this.rootEl.querySelector("canvas");
    if (!canvas) return;
    canvas.removeEventListener("webglcontextlost", this.boundOnLost);
  }

  private handleContextLost(e: Event) {
    log.error("[WebGLErrorBoundary] webglcontextlost", e);
    e.preventDefault?.();
    this.setState({ contextLost: true });
  }

  private reload = () => {
    if (typeof window !== "undefined") window.location.reload();
  };

  render() {
    if (this.state.contextLost || this.state.renderError) {
      const message = this.state.contextLost
        ? "The 3D viewer lost its graphics context. This usually means the GPU was reset or the tab ran low on memory."
        : (this.state.renderError?.message || "An unexpected 3D rendering error occurred.");
      return (
        <div ref={(el) => { this.rootEl = el; }}
          className="flex h-full w-full flex-col items-center justify-center gap-3 p-6"
          style={{ background: "#FDF8F3", color: "#5C4A3A" }}>
          <div style={{ fontSize: 14, fontWeight: 500 }}>3D viewer unavailable</div>
          <div style={{ fontSize: 11, color: "#ADA093", maxWidth: 360, textAlign: "center" }}>{message}</div>
          <button onClick={this.reload} className="no-focus-ring rounded px-3 py-1.5"
            style={{ background: "transparent", border: "1px solid #e7551a", color: "#e7551a", fontSize: 11, cursor: "pointer" }}>
            Reload page
          </button>
        </div>
      );
    }
    return (
      <div ref={(el) => { this.rootEl = el; }} style={{ width: "100%", height: "100%" }}>
        {this.props.children}
      </div>
    );
  }
}
