"use client";

/**
 * ProjectDrawerToggle — mounts the project drawer and wires ⌘O / Ctrl+O
 * to toggle it. Also exposes an imperative open() handle for the top-nav
 * button.
 */

import React, { useState, useEffect, useCallback, createContext, useContext } from "react";
import { ProjectDrawer } from "./ProjectDrawer";

interface DrawerContextValue {
  open: boolean;
  toggle: () => void;
  setOpen: (v: boolean) => void;
}

const DrawerContext = createContext<DrawerContextValue | null>(null);

export function useProjectDrawer() {
  const ctx = useContext(DrawerContext);
  if (!ctx) {
    return { open: false, toggle: () => {}, setOpen: () => {} };
  }
  return ctx;
}

export function ProjectDrawerProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((o) => !o), []);
  const close = useCallback(() => setOpen(false), []);

  // ⌘O / Ctrl+O to toggle
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.tagName === "INPUT" ||
          t.tagName === "TEXTAREA" ||
          t.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [toggle]);

  return (
    <DrawerContext.Provider value={{ open, toggle, setOpen }}>
      {children}
      <ProjectDrawer open={open} onClose={close} />
    </DrawerContext.Provider>
  );
}
