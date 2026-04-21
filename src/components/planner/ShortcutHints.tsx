"use client";

// Tiny dismissible pill showing the available keyboard shortcuts on
// the planner page. Appears at the bottom-right for ~10s on first
// mount, can be reopened from the top bar if hidden. Intentionally
// unobtrusive — most users will never read it, and that's fine.

import { useEffect, useState } from "react";
import { Keyboard, X } from "lucide-react";

const STORAGE_KEY = "planner.shortcuts.hintDismissed.v1";

const SHORTCUTS: Array<{ key: string; label: string }> = [
  { key: "G", label: "Generate arrangements" },
  { key: "Enter", label: "Apply selected" },
  { key: "← →", label: "Prev / next option" },
  { key: "E", label: "Export project" },
  { key: "S", label: "Share link" },
];

export function ShortcutHints() {
  const [open, setOpen] = useState(false);
  const [dismissedOnce, setDismissedOnce] = useState(false);

  // First-time behaviour: show briefly, remember the dismissal.
  useEffect(() => {
    try {
      const dismissed = localStorage.getItem(STORAGE_KEY) === "1";
      setDismissedOnce(dismissed);
      if (!dismissed) {
        setOpen(true);
      }
    } catch {
      setOpen(true);
    }
  }, []);

  const handleDismiss = () => {
    setOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {}
    setDismissedOnce(true);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="no-focus-ring fixed rounded hover:bg-[#F5ECE2]"
        title="Show keyboard shortcuts"
        style={{
          bottom: 14,
          right: 14,
          padding: 6,
          background: "#FDF8F3",
          border: "1px solid #E8DDD0",
          color: "#ADA093",
          cursor: "pointer",
          boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        }}
      >
        <Keyboard className="h-3 w-3" />
      </button>
    );
  }

  return (
    <div
      className="fixed rounded"
      style={{
        bottom: 14,
        right: 14,
        background: "#FDF8F3",
        border: "1px solid #E8DDD0",
        padding: "8px 10px",
        minWidth: 220,
        boxShadow: "0 2px 8px rgba(0,0,0,0.06)",
      }}
    >
      <div
        className="flex items-center justify-between"
        style={{ marginBottom: 6 }}
      >
        <span
          className="flex items-center gap-1.5"
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: "#5C4A3A",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          <Keyboard className="h-3 w-3" />
          Shortcuts
        </span>
        <button
          onClick={handleDismiss}
          className="no-focus-ring rounded hover:bg-[#F5ECE2]"
          style={{
            padding: 1,
            color: "#ADA093",
            background: "transparent",
            border: "none",
            cursor: "pointer",
          }}
          title={dismissedOnce ? "Hide" : "Hide (won't show again)"}
        >
          <X className="h-3 w-3" />
        </button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {SHORTCUTS.map((s) => (
          <div
            key={s.key}
            className="flex items-center justify-between"
            style={{ fontSize: 10 }}
          >
            <span style={{ color: "#5C4A3A" }}>{s.label}</span>
            <kbd
              className="font-mono"
              style={{
                padding: "1px 5px",
                background: "#F5ECE2",
                border: "1px solid #E8DDD0",
                borderRadius: 3,
                fontSize: 9,
                color: "#5C4A3A",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {s.key}
            </kbd>
          </div>
        ))}
      </div>
    </div>
  );
}
