"use client";

import { useEffect, useState, useRef } from "react";
import { useStore } from "@/lib/store";
import {
  createProject, stripRuntimeFields, listProjects,
  loadProject, saveProject as saveToIDB, deleteProject,
  type ProjectSummary,
} from "@/lib/projects/projectStore";
import { Plus, Trash2, Edit3, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { formatRelativeTime } from "@/lib/utils/relativeTime";

export function ProjectPicker() {
  const [open, setOpen] = useState(false);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const currentId = useStore((s) => s.currentProjectId);
  const currentName = useStore((s) => s.currentProjectName);
  const setCurrentProject = useStore((s) => s.setCurrentProject);
  const furnitureCount = useStore((s) => s.furniture.length);
  const updateFurniture = useStore((s) => s.updateFurniture);

  const refresh = async () => setProjects(await listProjects());
  useEffect(() => { refresh(); }, [currentId]);

  // Bootstrap: create default project on first load
  const bootstrapped = useRef(false);
  useEffect(() => {
    if (bootstrapped.current || currentId || furnitureCount === 0) return;
    bootstrapped.current = true;
    (async () => {
      const all = await listProjects();
      if (all.length > 0) {
        const p = await loadProject(all[0].id);
        if (p) {
          useStore.getState().setCurrentProject(p.id, p.name, p.createdAt);
          // Apply saved positions to current furniture
          for (const saved of p.furniture) {
            const current = useStore.getState().furniture.find((f) => f.id === saved.id);
            if (current) {
              updateFurniture(saved.id, {
                x: saved.x, z: saved.z, rotation: saved.rotation,
                visible: saved.visible, isHidden: saved.isHidden,
              });
            }
          }
          toast.success(`Loaded "${p.name}"`);
          return;
        }
      }
      const p = createProject("Default Layout", "apartamento");
      p.furniture = stripRuntimeFields(useStore.getState().furniture);
      await saveToIDB(p);
      useStore.getState().setCurrentProject(p.id, p.name, p.createdAt);
    })();
  }, [furnitureCount, currentId]);

  const handleNew = async () => {
    const name = prompt("Project name:", `Layout ${new Date().toLocaleDateString()}`);
    if (!name) return;
    const p = createProject(name, "apartamento");
    p.furniture = stripRuntimeFields(useStore.getState().furniture);
    await saveToIDB(p);
    setCurrentProject(p.id, p.name, p.createdAt);
    toast.success(`Created "${name}"`);
    setOpen(false);
    refresh();
  };

  const handleOpen = async (id: string) => {
    const p = await loadProject(id);
    if (!p) return;
    setCurrentProject(p.id, p.name, p.createdAt);
    for (const saved of p.furniture) {
      const current = useStore.getState().furniture.find((f) => f.id === saved.id);
      if (current) {
        updateFurniture(saved.id, {
          x: saved.x, z: saved.z, rotation: saved.rotation,
          visible: saved.visible, isHidden: saved.isHidden,
        });
      }
    }
    toast.success(`Loaded "${p.name}"`);
    setOpen(false);
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete "${name}"?`)) return;
    await deleteProject(id);
    toast.success("Project deleted");
    if (id === currentId) setCurrentProject(null, "Untitled", null);
    refresh();
  };

  const handleRename = async () => {
    if (!currentId) return;
    const newName = prompt("New name:", currentName);
    if (!newName || newName === currentName) return;
    const p = await loadProject(currentId);
    if (!p) return;
    p.name = newName;
    await saveToIDB(p);
    setCurrentProject(p.id, newName, p.createdAt);
    toast.success("Renamed");
    refresh();
  };

  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="no-focus-ring flex items-center gap-1"
        style={{ background: "transparent", border: "none", padding: 0, fontSize: 12, fontWeight: 400, color: "#ADA093", cursor: "pointer" }}>
        <span>Interior Studio</span>
        <ChevronDown className={`h-3 w-3 transition ${open ? "rotate-180" : ""}`} style={{ color: "#B9AA9B" }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="panel-scroll absolute left-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-lg border p-1 shadow-lg"
            style={{ background: "#FDF8F3", borderColor: "#E8DDD0", minWidth: 240 }}>
            {currentName && (
              <div className="px-2 py-1 text-[9px]" style={{ color: "#ADA093", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Current: {currentName}
              </div>
            )}
          <button onClick={handleNew}
            className="no-focus-ring flex w-full items-center gap-2 rounded px-2 py-1.5 text-[11px] font-semibold transition hover:bg-[#F5ECE2]"
            style={{ color: "#e7551a" }}>
            <Plus className="h-3 w-3" /> New project
          </button>
          {currentId && (
            <button onClick={handleRename}
              className="no-focus-ring flex w-full items-center gap-2 rounded px-2 py-1.5 text-[11px] transition hover:bg-[#F5ECE2]"
              style={{ color: "#5C4A3A" }}>
              <Edit3 className="h-3 w-3" /> Rename current
            </button>
          )}
          <div className="my-1 h-px" style={{ background: "#E8DDD0" }} />
          {projects.length === 0 && (
            <div className="px-2 py-2 text-[10px]" style={{ color: "#ADA093" }}>No saved projects</div>
          )}
          {projects.map((p) => (
            <div key={p.id} className={`group flex items-center gap-1 rounded px-1 ${p.id === currentId ? "" : "hover:bg-[#F5ECE2]"}`}
              style={p.id === currentId ? { background: "#FFF5ED", borderLeft: "2px solid #e7551a", paddingLeft: 6 } : {}}>
              <button onClick={() => handleOpen(p.id)}
                className="no-focus-ring flex-1 py-1.5 text-left text-[11px]"
                style={{ color: p.id === currentId ? "#e7551a" : "#5C4A3A" }}>
                <div className="truncate font-medium">{p.name}</div>
                <div className="text-[9px]" style={{ color: "#ADA093" }}>
                  {p.itemCount} items · {formatRelativeTime(p.updatedAt)}
                </div>
              </button>
              <button onClick={() => handleDelete(p.id, p.name)}
                className="no-focus-ring rounded p-1 opacity-0 group-hover:opacity-100 hover:bg-red-100"
                style={{ color: "#b45309" }}>
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          </div>
        </>
      )}
    </div>
  );
}
