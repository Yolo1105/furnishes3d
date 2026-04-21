/**
 * UndoRedoBar — undo/redo controls + history dropdown.
 *
 * Compact icon pair (Undo / Redo) with a chevron that reveals the last
 * N versions. Clicking any version jumps to it directly. Disabled states
 * are visible when there's nothing to undo or redo.
 *
 * Sits in the Studio top bar. Fires `useHistory` actions; that hook
 * calls the backend and triggers `replaceScene`.
 */

"use client";

import { useState } from "react";
import { Undo2, Redo2, History, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { HistoryVersion } from "@/hooks/use-history";

type Props = {
  canUndo: boolean;
  canRedo: boolean;
  busy: "save" | "undo" | "redo" | null;
  history: HistoryVersion[];
  onUndo: () => void;
  onRedo: () => void;
  onJumpTo: (versionId: number) => void;
};

export function UndoRedoBar({
  canUndo,
  canRedo,
  busy,
  history,
  onUndo,
  onRedo,
  onJumpTo,
}: Props) {
  const [dropdownOpen, setDropdownOpen] = useState(false);

  return (
    <div className="relative flex items-center gap-0.5">
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo || busy === "undo"}
        aria-label="Undo"
        title={canUndo ? "Undo last change" : "Nothing to undo"}
        className={cn(
          "font-ui border-border flex h-7 w-7 items-center justify-center border transition-colors",
          canUndo && busy !== "undo"
            ? "hover:border-accent hover:bg-accent/5 text-foreground"
            : "text-muted-foreground/40 cursor-not-allowed"
        )}
      >
        {busy === "undo" ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Undo2 className="h-3 w-3" />
        )}
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo || busy === "redo"}
        aria-label="Redo"
        title={canRedo ? "Redo last undo" : "Nothing to redo"}
        className={cn(
          "font-ui border-border flex h-7 w-7 items-center justify-center border transition-colors",
          canRedo && busy !== "redo"
            ? "hover:border-accent hover:bg-accent/5 text-foreground"
            : "text-muted-foreground/40 cursor-not-allowed"
        )}
      >
        {busy === "redo" ? (
          <Loader2 className="h-3 w-3 animate-spin" />
        ) : (
          <Redo2 className="h-3 w-3" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setDropdownOpen((o) => !o)}
        aria-label="Show version history"
        title="Version history"
        disabled={history.length === 0}
        className={cn(
          "font-ui border-border flex h-7 w-7 items-center justify-center border transition-colors",
          history.length > 0
            ? "hover:border-accent hover:bg-accent/5 text-foreground"
            : "text-muted-foreground/40 cursor-not-allowed",
          dropdownOpen && "border-accent bg-accent/5"
        )}
      >
        <History className="h-3 w-3" />
      </button>

      {dropdownOpen && history.length > 0 && (
        <div className="border-border bg-card absolute right-0 top-full z-50 mt-1 flex w-64 max-h-80 flex-col overflow-y-auto border p-1 shadow-md">
          <div className="font-ui text-muted-foreground border-border border-b px-2 py-1 text-[9px] uppercase tracking-wider">
            Version history · {history.length}
          </div>
          {[...history].reverse().slice(0, 20).map((v) => (
            <button
              key={v.version_id}
              type="button"
              onClick={() => {
                onJumpTo(v.version_id);
                setDropdownOpen(false);
              }}
              className="group hover:bg-muted flex items-center justify-between px-2 py-1 text-left"
            >
              <div className="flex min-w-0 flex-col">
                <span className="font-body text-foreground truncate text-[11px]">
                  {v.name ?? prettifyTrigger(v.trigger)}
                </span>
                {v.timestamp && (
                  <span className="font-body text-muted-foreground text-[9px]">
                    {formatTime(v.timestamp)}
                  </span>
                )}
              </div>
              <span className="font-ui text-muted-foreground group-hover:text-accent ml-2 text-[9px] tabular-nums">
                v{v.version_id}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function prettifyTrigger(trigger?: string): string {
  if (!trigger) return "Saved version";
  return trigger
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}
