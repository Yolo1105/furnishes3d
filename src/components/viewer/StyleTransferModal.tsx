"use client";

/**
 * StyleTransferModal — pick a source project, preview the style, apply
 * as tints to the current scene.
 *
 * Flow:
 *   1. Opens from a button in the viewer right sidebar
 *   2. Shows dropdown of generated projects (sceneSource=room-director)
 *   3. User picks one → "Extract style" fires extractStyleBible
 *   4. Shows a palette preview + "Apply to this scene" button
 *   5. Applying tints pushes a single undo snapshot — ⌘Z reverts all changes
 *
 * Design: non-destructive by default. User always gets a preview before apply.
 */

import React, { useState, useEffect, useCallback } from "react";
import { X, Sparkles, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import {
  listProjects,
  type ProjectSummary,
} from "@/lib/projects/projectStore";
import {
  extractStyleBible,
  previewStyleTransfer,
  applyStyleTransfer,
  type PieceTint,
} from "@/lib/style-transfer/client";
import type { StyleBible } from "@/lib/director/rd-native-schema";
import { LoadingState } from "@/components/shared/StateDisplays";
import { useStore } from "@/lib/store";

interface Props {
  open: boolean;
  onClose: () => void;
}

type Stage =
  | { kind: "pick" }
  | { kind: "extracting"; projectId: string }
  | { kind: "previewing"; bible: StyleBible }
  | { kind: "ready"; bible: StyleBible; tints: PieceTint[] }
  | { kind: "applied"; count: number }
  | { kind: "error"; message: string };

export function StyleTransferModal({ open, onClose }: Props) {
  const [stage, setStage] = useState<Stage>({ kind: "pick" });
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const currentProjectId = useStore((s) => s.currentProjectId);

  // Load candidate source projects on open
  useEffect(() => {
    if (!open) return;
    setStage({ kind: "pick" });
    setSelectedId(null);
    (async () => {
      try {
        const all = await listProjects();
        // Only generated projects, and not the one currently loaded
        setProjects(
          all.filter(
            (p) =>
              p.sceneSource === "room-director" && p.id !== currentProjectId
          )
        );
      } catch {
        setProjects([]);
      }
    })();
  }, [open, currentProjectId]);

  // Escape to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  const extract = useCallback(async () => {
    if (!selectedId) return;
    setStage({ kind: "extracting", projectId: selectedId });
    const result = await extractStyleBible(selectedId);
    if ("kind" in result) {
      if (["unavailable", "bad_source", "bad_response", "network"].includes(result.kind)) {
        setStage({ kind: "error", message: result.message });
        return;
      }
    }
    // Got a StyleBible
    const bible = result as StyleBible;
    setStage({ kind: "previewing", bible });

    // Now fetch tints
    const preview = await previewStyleTransfer(bible);
    if ("kind" in preview) {
      setStage({ kind: "error", message: preview.message });
      return;
    }
    setStage({ kind: "ready", bible, tints: preview.tints });
  }, [selectedId]);

  const apply = useCallback(() => {
    if (stage.kind !== "ready") return;
    const count = applyStyleTransfer(stage.tints);
    setStage({ kind: "applied", count });
    toast.success(`Style applied to ${count} piece${count === 1 ? "" : "s"}. Press ⌘Z to revert.`);
    setTimeout(onClose, 1200);
  }, [stage, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="style-transfer-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 900,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(61,47,34,0.35)",
        backdropFilter: "blur(2px)",
        padding: 20,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "#FDF8F3",
          border: "1px solid #E8DDD0",
          borderRadius: 8,
          boxShadow: "0 4px 20px rgba(61,47,34,0.15)",
          width: "100%",
          maxWidth: 480,
          padding: 24,
          color: "#5C4A3A",
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between" style={{ marginBottom: 18 }}>
          <div className="flex items-center gap-2">
            <Sparkles size={14} style={{ color: "#C4915A" }} />
            <h2 id="style-transfer-title" style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>
              Transfer style from another room
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{ background: "transparent", border: "none", cursor: "pointer", color: "#ADA093", padding: 2 }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Body — stages */}
        {stage.kind === "pick" && (
          <PickStage
            projects={projects}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onExtract={extract}
          />
        )}
        {stage.kind === "extracting" && (
          <LoadingState label="Extracting style…" sublabel="Reading palette + materials" />
        )}
        {stage.kind === "previewing" && (
          <LoadingState label={`Preparing "${stage.bible.name}" for this scene…`} sublabel="Computing color corrections" />
        )}
        {stage.kind === "ready" && (
          <ReadyStage bible={stage.bible} tints={stage.tints} onApply={apply} onBack={() => setStage({ kind: "pick" })} />
        )}
        {stage.kind === "applied" && (
          <AppliedStage count={stage.count} />
        )}
        {stage.kind === "error" && (
          <ErrorStage message={stage.message} onBack={() => setStage({ kind: "pick" })} />
        )}
      </div>
    </div>
  );
}

function PickStage({
  projects,
  selectedId,
  onSelect,
  onExtract,
}: {
  projects: ProjectSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onExtract: () => void;
}) {
  if (projects.length === 0) {
    return (
      <div style={{ padding: "16px 0" }}>
        <p style={{ fontSize: 12, lineHeight: 1.55, color: "#8A7461", margin: 0 }}>
          No other generated rooms found. Generate a room first, save it, then come back here
          to transfer its style to this scene.
        </p>
      </div>
    );
  }

  return (
    <>
      <p style={{ fontSize: 12, lineHeight: 1.55, color: "#8A7461", margin: 0, marginBottom: 12 }}>
        Pick a previously-generated room. Its color palette will be applied as tints to your
        current scene. The backend does the color-math; you preview before applying.
      </p>
      <div style={{ maxHeight: 180, overflow: "auto", border: "1px solid #E8DDD0", borderRadius: 4, marginBottom: 14 }}>
        {projects.slice(0, 8).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelect(p.id)}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "8px 10px",
              background: selectedId === p.id ? "#F5ECE2" : "white",
              border: "none",
              borderBottom: "1px solid #E8DDD0",
              cursor: "pointer",
              fontSize: 12,
              color: "#5C4A3A",
            }}
          >
            <div style={{ fontWeight: 500 }}>{p.name || "Untitled"}</div>
            <div style={{ fontSize: 10, color: "#ADA093", marginTop: 2 }}>
              {p.itemCount} piece{p.itemCount === 1 ? "" : "s"} ·{" "}
              {new Date(p.updatedAt).toLocaleDateString()}
            </div>
          </button>
        ))}
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onExtract}
          disabled={!selectedId}
          className="flex items-center gap-1 rounded px-3 py-1.5 text-xs font-medium"
          style={{
            background: selectedId ? "#C4915A" : "#E8DDD0",
            color: selectedId ? "#FDF8F3" : "#ADA093",
            cursor: selectedId ? "pointer" : "not-allowed",
          }}
        >
          Extract style <ArrowRight size={12} />
        </button>
      </div>
    </>
  );
}

function ReadyStage({
  bible,
  tints,
  onApply,
  onBack,
}: {
  bible: StyleBible;
  tints: PieceTint[];
  onApply: () => void;
  onBack: () => void;
}) {
  const paletteEntries = Object.entries(bible.palette).filter(
    ([, v]) => typeof v === "string"
  ) as [string, string][];

  return (
    <>
      <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
        {bible.name}
      </div>
      <div style={{ fontSize: 11, color: "#8A7461", marginBottom: 14 }}>
        {bible.mood} · {bible.lighting} lighting · {tints.length} pieces to retint
      </div>

      {/* Palette swatches */}
      <div className="flex gap-1.5" style={{ marginBottom: 14 }}>
        {paletteEntries.map(([role, hex]) => (
          <div key={role} className="flex flex-col items-center gap-1">
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 4,
                background: hex,
                border: "1px solid #E8DDD0",
              }}
              title={`${role}: ${hex}`}
            />
            <span style={{ fontSize: 9, color: "#ADA093", textTransform: "capitalize" }}>
              {role.replace(/_/g, " ").slice(0, 8)}
            </span>
          </div>
        ))}
      </div>

      <div style={{ fontSize: 11, color: "#8A7461", lineHeight: 1.5, marginBottom: 16 }}>
        Applying will retint each piece&apos;s color. The change is a single undo step — press
        ⌘Z after applying to fully revert.
      </div>

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="rounded border px-3 py-1.5 text-xs font-medium"
          style={{ borderColor: "#E8DDD0", background: "white", color: "#5C4A3A" }}
        >
          Back
        </button>
        <button
          type="button"
          onClick={onApply}
          className="rounded px-3 py-1.5 text-xs font-medium"
          style={{ background: "#C4915A", color: "#FDF8F3" }}
        >
          Apply to this scene
        </button>
      </div>
    </>
  );
}

function AppliedStage({ count }: { count: number }) {
  return (
    <div style={{ padding: "12px 0", textAlign: "center" }}>
      <Sparkles size={24} style={{ color: "#C4915A", display: "inline-block", marginBottom: 8 }} />
      <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 4 }}>
        Style applied to {count} piece{count === 1 ? "" : "s"}
      </div>
      <div style={{ fontSize: 11, color: "#8A7461" }}>
        Press ⌘Z to revert, if you change your mind.
      </div>
    </div>
  );
}

function ErrorStage({ message, onBack }: { message: string; onBack: () => void }) {
  return (
    <>
      <div style={{ fontSize: 12, color: "#A54D3D", padding: "8px 12px", background: "#FDF0EC", borderRadius: 4, marginBottom: 14 }}>
        {message}
      </div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onBack}
          className="rounded border px-3 py-1.5 text-xs font-medium"
          style={{ borderColor: "#E8DDD0", background: "white", color: "#5C4A3A" }}
        >
          Try again
        </button>
      </div>
    </>
  );
}
