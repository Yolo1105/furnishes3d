"use client";

/**
 * AnalyticsToggle — mounts the analytics dashboard and wires the
 * "?" keyboard shortcut to toggle it.
 */

import React, { useState, useEffect, useCallback } from "react";
import { AnalyticsDashboard } from "./AnalyticsDashboard";

export function AnalyticsToggle() {
  const [open, setOpen] = useState(false);

  const toggle = useCallback(() => setOpen((o) => !o), []);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Ignore when typing in inputs / textareas / contenteditable
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable)
      ) {
        return;
      }

      // `?` shortcut (Shift + /). Guard against modifier keys to not steal
      // legit browser shortcuts.
      if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [toggle]);

  return <AnalyticsDashboard open={open} onClose={close} />;
}
