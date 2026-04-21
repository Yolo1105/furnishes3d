"use client";

/**
 * ProjectDrawer — global unified project list, accessible from every route.
 *
 * Fixes UX audit gap: "Three places to see 'your stuff'. All slightly
 * different." Now there's one canonical source.
 *
 * Toggle: click the "Projects" button in the top nav, or press Ctrl+O (or ⌘O).
 *
 * Shows all saved projects grouped by source (Generated vs Edited in viewer).
 * Click any project to load it into the store and navigate to the right route
 * (Viewer for viewer-native, Studio for generated if user wants, or Viewer
 * either way — consistent with existing behavior).
 *
 * Features:
 *   - Unified list — no more per-route project pickers
 *   - Inline delete + rename (rename = TBD; kept simple here)
 *   - "New project" button → clears currentProjectId
 *   - Live update via BroadcastChannel when other tabs save
 */

import React, { useEffect, useState, useCallback } from "react";
import { X, FolderOpen, Trash2, Plus, FileText, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  listProjects,
  deleteProject,
  type ProjectSummary,
} from "@/lib/projects/projectStore";
import { loadProjectIntoStore } from "@/lib/projects/projectLifecycle";
import { subscribeTabEvents } from "@/lib/projects/tabCoordination";
import { useStore } from "@/lib/store";

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ProjectDrawer({ open, onClose }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const currentProjectId = useStore((s) => s.currentProjectId);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const all = await listProjects();
      setProjects(all);
    } catch {
      setProjects([]);
    }
    setLoading(false);
  }, []);

  // Load on open
  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  // Live update when other tabs save
  useEffect(() => {
    if (!open) return;
    const unsub = subscribeTabEvents((event) => {
      if (
        event.kind === "project_saved" ||
        event.kind === "project_deleted"
      ) {
        refresh();
      }
    });
    return unsub;
  }, [open, refresh]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  const handleLoad = async (id: string) => {
    try {
      await loadProjectIntoStore(id);
      toast.success("Project loaded");
      onClose();
    } catch (err) {
      toast.error("Couldn't load project");
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Delete this project?")) return;
    try {
      await deleteProject(id);
      await refresh();
      toast.success("Deleted");
    } catch {
      toast.error("Couldn't delete project");
    }
  };

  const handleNew = () => {
    useStore.getState().setCurrentProject(null, "", null);
    onClose();
  };

  if (!open) return null;

  const generated = projects.filter((p) => p.sceneSource === "room-director");
  const viewerNative = projects.filter((p) => p.sceneSource === "viewer");

  return (
    <div
      role="dialog"
      aria-label="Projects"
      style={{
        position: "fixed",
        top: 40,
        left: 0,
        bottom: 0,
        width: 360,
        background: "#FDF8F3",
        borderRight: "1px solid #E8DDD0",
        boxShadow: "2px 0 10px rgba(61,47,34,0.08)",
        zIndex: 800,
        display: "flex",
        flexDirection: "column",
        color: "#5C4A3A",
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b"
        style={{ borderColor: "#E8DDD0", padding: "10px 16px" }}
      >
        <div className="flex items-center gap-2">
          <FolderOpen size={14} style={{ color: "#C4915A" }} />
          <span style={{ fontSize: 13, fontWeight: 600 }}>Projects</span>
          <span style={{ fontSize: 10, color: "#ADA093", marginLeft: 4 }}>
            {projects.length}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNew}
            title="Start a new empty project"
            style={{
              background: "transparent",
              border: "1px solid #E8DDD0",
              borderRadius: 4,
              padding: "2px 6px",
              cursor: "pointer",
              color: "#5C4A3A",
              fontSize: 10,
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Plus size={11} /> New
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "#ADA093",
              padding: 2,
            }}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto" style={{ padding: "12px 16px" }}>
        {loading ? (
          <div style={{ fontSize: 11, color: "#ADA093" }}>Loading…</div>
        ) : projects.length === 0 ? (
          <EmptyHint />
        ) : (
          <>
            {generated.length > 0 && (
              <ProjectGroup
                title="Generated rooms"
                icon={<Sparkles size={11} />}
                projects={generated}
                currentId={currentProjectId}
                onLoad={handleLoad}
                onDelete={handleDelete}
              />
            )}
            {viewerNative.length > 0 && (
              <ProjectGroup
                title="Edited in viewer"
                icon={<FileText size={11} />}
                projects={viewerNative}
                currentId={currentProjectId}
                onLoad={handleLoad}
                onDelete={handleDelete}
              />
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div
        className="border-t"
        style={{
          borderColor: "#E8DDD0",
          padding: "8px 16px",
          fontSize: 10,
          color: "#ADA093",
        }}
      >
        Press <kbd style={{ fontFamily: "ui-monospace, monospace" }}>⌘O</kbd>{" "}
        to toggle · <kbd style={{ fontFamily: "ui-monospace, monospace" }}>Esc</kbd>{" "}
        to close
      </div>
    </div>
  );
}

function EmptyHint() {
  return (
    <div style={{ padding: "24px 0", textAlign: "center" }}>
      <FolderOpen
        size={24}
        style={{ color: "#D6C8B8", marginBottom: 10, display: "inline-block" }}
      />
      <div style={{ fontSize: 12, fontWeight: 500, marginBottom: 4 }}>
        No projects yet
      </div>
      <div style={{ fontSize: 11, color: "#ADA093", lineHeight: 1.5 }}>
        Generate or edit a scene, press <kbd>⌘S</kbd> to save it as a project,
        and it'll appear here.
      </div>
    </div>
  );
}

function ProjectGroup({
  title,
  icon,
  projects,
  currentId,
  onLoad,
  onDelete,
}: {
  title: string;
  icon: React.ReactNode;
  projects: ProjectSummary[];
  currentId: string | null;
  onLoad: (id: string) => void;
  onDelete: (id: string, e: React.MouseEvent) => void;
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div
        className="flex items-center gap-1.5"
        style={{
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          color: "#ADA093",
          marginBottom: 8,
        }}
      >
        {icon}
        <span>{title}</span>
        <span style={{ marginLeft: "auto", color: "#ADA093" }}>
          {projects.length}
        </span>
      </div>
      <div className="flex flex-col gap-1">
        {projects.map((p) => (
          <ProjectRow
            key={p.id}
            project={p}
            isCurrent={p.id === currentId}
            onLoad={() => onLoad(p.id)}
            onDelete={(e) => onDelete(p.id, e)}
          />
        ))}
      </div>
    </div>
  );
}

function ProjectRow({
  project,
  isCurrent,
  onLoad,
  onDelete,
}: {
  project: ProjectSummary;
  isCurrent: boolean;
  onLoad: () => void;
  onDelete: (e: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      onClick={onLoad}
      className="group flex items-center gap-2 rounded border text-left"
      style={{
        borderColor: isCurrent ? "#C4915A" : "#E8DDD0",
        background: isCurrent ? "#FFF5ED" : "white",
        padding: "8px 10px",
        transition: "background 120ms",
        cursor: "pointer",
      }}
    >
      <div className="flex-1 overflow-hidden">
        <div
          className="flex items-center gap-1"
          style={{ fontSize: 12, fontWeight: 500, color: "#5C4A3A" }}
        >
          <span className="truncate">{project.name || "Untitled"}</span>
          {isCurrent && (
            <span
              style={{
                fontSize: 9,
                color: "#C4915A",
                background: "#F5ECE2",
                padding: "1px 5px",
                borderRadius: 2,
                fontWeight: 600,
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Current
            </span>
          )}
        </div>
        <div style={{ fontSize: 10, color: "#ADA093", marginTop: 1 }}>
          {project.itemCount} piece{project.itemCount === 1 ? "" : "s"} ·{" "}
          {new Date(project.updatedAt).toLocaleDateString()}
        </div>
      </div>
      <button
        type="button"
        onClick={onDelete}
        aria-label="Delete"
        style={{
          background: "transparent",
          border: "none",
          cursor: "pointer",
          color: "#D6C8B8",
          padding: 4,
          borderRadius: 4,
        }}
        className="opacity-0 group-hover:opacity-100"
      >
        <Trash2 size={11} />
      </button>
    </button>
  );
}
