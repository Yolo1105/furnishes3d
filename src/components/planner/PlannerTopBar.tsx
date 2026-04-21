"use client";

import React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import {
  exportCurrentProject,
  shareCurrentProject,
} from "@/lib/planner-export";
import {
  Undo2,
  Redo2,
  Ruler,
  Eye,
  Footprints,
  ArrowLeft,
  Download,
  Share2,
} from "lucide-react";

export function PlannerTopBar() {
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  // Subscribe to stack lengths so the buttons re-render when they change.
  const undoStackLen = useStore((s) => s.undoStack.length);
  const redoStackLen = useStore((s) => s.redoStack.length);

  const showDimensions = usePlannerStore((s) => s.showDimensions);
  const showClearance = usePlannerStore((s) => s.showClearance);
  const showWalkability = usePlannerStore((s) => s.showWalkability);
  const toggleDimensions = usePlannerStore((s) => s.toggleDimensions);
  const toggleClearance = usePlannerStore((s) => s.toggleClearance);
  const toggleWalkability = usePlannerStore((s) => s.toggleWalkability);

  const canUndo = undoStackLen > 0;
  const canRedo = redoStackLen > 0;

  return (
    <header
      className="flex items-center border-b"
      style={{
        height: 48,
        minHeight: 48,
        background: "#FDF8F3",
        borderColor: "#E8DDD0",
        padding: "0 16px",
      }}
    >
      {/* Left: back link + breadcrumb */}
      <div className="flex items-center gap-3">
        <Link
          href="/"
          className="no-focus-ring flex items-center gap-1 rounded hover:bg-[#F5ECE2]"
          style={{
            padding: "4px 8px",
            color: "#5C4A3A",
            fontSize: 11,
            fontWeight: 500,
            textDecoration: "none",
          }}
          title="Back to viewer"
        >
          <ArrowLeft className="h-3 w-3" style={{ color: "#e7551a" }} />
          Back to viewer
        </Link>
        <span style={{ color: "#E8DDD0" }}>|</span>
        <div
          className="flex items-center gap-1.5"
          style={{ fontSize: 12, fontWeight: 400 }}
        >
          <span style={{ color: "#e7551a" }}>Furnishes</span>
          <span style={{ color: "#B9AA9B" }}>/</span>
          <span style={{ color: "#5C4A3A" }}>Room planner</span>
        </div>
      </div>

      {/* Center: visualization toggles */}
      <div className="flex flex-1 items-center justify-center gap-1">
        <ToggleButton
          icon={<Ruler className="h-3 w-3" />}
          label="Dimensions"
          active={showDimensions}
          onClick={toggleDimensions}
        />
        <ToggleButton
          icon={<Eye className="h-3 w-3" />}
          label="Clearance"
          active={showClearance}
          onClick={toggleClearance}
        />
        <ToggleButton
          icon={<Footprints className="h-3 w-3" />}
          label="Walkability"
          active={showWalkability}
          onClick={toggleWalkability}
        />
      </div>

      {/* Right: undo/redo + export/share (live) */}
      <div className="flex items-center gap-1">
        <IconButton
          onClick={canUndo ? undo : undefined}
          disabled={!canUndo}
          title={canUndo ? "Undo" : "Nothing to undo"}
        >
          <Undo2 className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton
          onClick={canRedo ? redo : undefined}
          disabled={!canRedo}
          title={canRedo ? "Redo" : "Nothing to redo"}
        >
          <Redo2 className="h-3.5 w-3.5" />
        </IconButton>
        <span style={{ color: "#E8DDD0", margin: "0 4px" }}>|</span>
        <TextButton
          icon={<Download className="h-3 w-3" />}
          label="Export"
          title="Download project as JSON (E)"
          onClick={() => {
            const r = exportCurrentProject();
            if (!r.ok) toast.error(r.error ?? "Export failed");
            else toast.success(`Exported ${r.filename}`);
          }}
        />
        <TextButton
          icon={<Share2 className="h-3 w-3" />}
          label="Share"
          title="Copy deep link to this project (S)"
          onClick={async () => {
            const r = await shareCurrentProject();
            if (!r.ok) toast.error(r.error ?? "Share failed");
            else if (r.copied) toast.success("Link copied to clipboard");
            else if (r.url) toast.message(`Share link: ${r.url}`);
          }}
        />
      </div>
    </header>
  );
}

// ─── Small local button primitives (no external UI lib) ───────────────────

function ToggleButton({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="no-focus-ring flex items-center gap-1.5 rounded transition"
      style={{
        border: `1px solid ${active ? "#e7551a" : "transparent"}`,
        background: active ? "#FFF5ED" : "transparent",
        color: active ? "#e7551a" : "#5C4A3A",
        padding: "5px 10px",
        fontSize: 11,
        fontWeight: 500,
        cursor: "pointer",
      }}
      title={`${label}${active ? " (on)" : ""}`}
    >
      {icon}
      {label}
    </button>
  );
}

function IconButton({
  onClick,
  disabled,
  title,
  children,
}: {
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="no-focus-ring rounded hover:bg-[#F5ECE2]"
      style={{
        padding: 5,
        color: disabled ? "#D6C8B8" : "#5C4A3A",
        background: "transparent",
        border: "none",
        cursor: disabled ? "not-allowed" : "pointer",
      }}
    >
      {children}
    </button>
  );
}

function TextButton({
  icon,
  label,
  disabled,
  onClick,
  title,
}: {
  icon: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className="no-focus-ring flex items-center gap-1 rounded hover:bg-[#F5ECE2]"
      style={{
        padding: "4px 8px",
        color: disabled ? "#D6C8B8" : "#5C4A3A",
        background: "transparent",
        border: "none",
        fontSize: 11,
        fontWeight: 500,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
      title={title ?? (disabled ? `${label} — coming soon` : label)}
    >
      {icon}
      {label}
    </button>
  );
}
