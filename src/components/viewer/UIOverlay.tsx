"use client";

import { useStore } from "@/lib/store";
import { stripRuntimeFields, PROJECT_SCHEMA_VERSION } from "@/lib/projects/projectStore";
import { Undo2, Redo2, Shield, RotateCcw, Sparkles, Sun, Camera, Download, Upload, MapPin } from "lucide-react";
import { toast } from "sonner";
import { useState, useRef } from "react";
import { ENV_PRESETS } from "@/lib/store/types";

export function UIOverlay() {
  const cameraMode = useStore((s) => s.cameraMode);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const undoDepth = useStore((s) => s.undoStack.length);
  const redoDepth = useStore((s) => s.redoStack.length);
  const preventCollision = useStore((s) => s.preventCollision);
  const setPreventCollision = useStore((s) => s.setPreventCollision);
  const showHotspots = useStore((s) => s.showHotspots);
  const setShowHotspots = useStore((s) => s.setShowHotspots);
  const resetLayout = useStore((s) => s.resetLayout);
  const showPostEffects = useStore((s) => s.showPostEffects);
  const setShowPostEffects = useStore((s) => s.setShowPostEffects);
  const envPreset = useStore((s) => s.envPreset);
  const setEnvPreset = useStore((s) => s.setEnvPreset);
  const exposure = useStore((s) => s.exposure);
  const setExposure = useStore((s) => s.setExposure);
  const ambientIntensity = useStore((s) => s.ambientIntensity);
  const setAmbientIntensity = useStore((s) => s.setAmbientIntensity);
  const directionalIntensity = useStore((s) => s.directionalIntensity);
  const setDirectionalIntensity = useStore((s) => s.setDirectionalIntensity);

  const [envOpen, setEnvOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Screenshot
  const handleScreenshot = () => {
    const canvas = document.querySelector("canvas");
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = "interior-studio.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    toast.success("Screenshot saved");
  };

  // JSON export
  const handleExport = () => {
    const s = useStore.getState();
    const data = {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      furniture: stripRuntimeFields(s.furniture),
      openings: s.openings,
      customWaypoints: s.customWaypoints,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.download = "interior-studio-layout.json";
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Layout exported");
  };

  // JSON import
  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result as string);
        if (!data.furniture || !Array.isArray(data.furniture)) throw new Error("Invalid layout file");
        const s = useStore.getState();
        s.pushSnapshot();
        for (const saved of data.furniture) {
          const cur = s.furniture.find((f) => f.id === saved.id);
          if (cur) s.updateFurniture(saved.id, { x: saved.x, z: saved.z, rotation: saved.rotation, visible: saved.visible });
        }
        if (data.customWaypoints) s.setCustomWaypoints(data.customWaypoints);
        toast.success(`Imported ${data.furniture.length} items`);
      } catch (err) {
        toast.error("Invalid layout file");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  if (cameraMode !== "orbit") return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0">
      <div
        className="pointer-events-auto mx-auto mt-4 flex w-fit items-center gap-1 rounded-xl border p-1.5 shadow-[0_10px_30px_-12px_rgba(92,74,58,0.25)]"
        style={{ background: "#FDF8F3", borderColor: "#E8DDD0" }}
      >
        {/* Undo / Redo */}
        <ToolButton onClick={undo} disabled={undoDepth === 0} title={`Undo (${undoDepth})`}><Undo2 className="h-4 w-4" /></ToolButton>
        <ToolButton onClick={redo} disabled={redoDepth === 0} title={`Redo (${redoDepth})`}><Redo2 className="h-4 w-4" /></ToolButton>

        <Divider />

        <ToolButton onClick={() => { setPreventCollision(!preventCollision); toast.info(`Collision ${!preventCollision ? "ON" : "OFF"}`); }} active={preventCollision} title="Prevent collisions (C)">
          <Shield className="h-4 w-4" />
        </ToolButton>
        <ToolButton onClick={() => { setShowHotspots(!showHotspots); toast.info(`Floor spots ${!showHotspots ? "ON" : "OFF"}`); }} active={showHotspots} title="Show floor navigation spots">
          <MapPin className="h-4 w-4" />
        </ToolButton>

        <Divider />

        <ToolButton onClick={() => { resetLayout(); toast.success("Layout reset"); }} title="Reset layout">
          <RotateCcw className="h-4 w-4" />
        </ToolButton>

        <Divider />

        {/* Environment + Lighting */}
        <div className="relative">
          <ToolButton onClick={() => setEnvOpen(!envOpen)} active={envOpen} title="Environment & lighting">
            <Sun className="h-4 w-4" />
          </ToolButton>
          {envOpen && (
            <>
              <div className="fixed inset-0" style={{ zIndex: 40 }} onClick={() => setEnvOpen(false)} />
              <div className="absolute left-1/2 top-full mt-2 -translate-x-1/2 rounded-lg border shadow-lg"
                style={{ background: "#FDF8F3", borderColor: "#E8DDD0", width: 210, zIndex: 50, padding: 12 }}>

                <SliderLabel>Environment</SliderLabel>
                <select value={envPreset} onChange={(e) => setEnvPreset(e.target.value)}
                  style={{ width: "100%", background: "#fff", border: "1px solid #E8DDD0", borderRadius: 4, padding: "4px 8px", fontSize: 11, color: "#5C4A3A", marginBottom: 10, cursor: "pointer" }}>
                  {ENV_PRESETS.map((p) => (<option key={p.value} value={p.value}>{p.label}</option>))}
                </select>

                <SliderRow label="Exposure" value={exposure} min={0.1} max={3} step={0.05} onChange={setExposure} />
                <SliderRow label="Ambient" value={ambientIntensity} min={0} max={1.5} step={0.05} onChange={setAmbientIntensity} />
                <SliderRow label="Directional" value={directionalIntensity} min={0} max={2} step={0.1} onChange={setDirectionalIntensity} />
              </div>
            </>
          )}
        </div>

        <ToolButton onClick={() => { setShowPostEffects(!showPostEffects); toast.info(`Effects ${!showPostEffects ? "ON" : "OFF"}`); }} active={showPostEffects} title="Visual effects">
          <Sparkles className="h-4 w-4" />
        </ToolButton>

        <Divider />

        {/* Screenshot + Export/Import */}
        <ToolButton onClick={handleScreenshot} title="Screenshot (PNG)"><Camera className="h-4 w-4" /></ToolButton>
        <ToolButton onClick={handleExport} title="Export layout (JSON)"><Download className="h-4 w-4" /></ToolButton>
        <ToolButton onClick={() => fileRef.current?.click()} title="Import layout (JSON)"><Upload className="h-4 w-4" /></ToolButton>
        <input ref={fileRef} type="file" accept=".json" onChange={handleImport} className="hidden" />
      </div>
    </div>
  );
}

function SliderLabel({ children }: { children: React.ReactNode }) {
  return <div style={{ fontSize: 10, fontWeight: 600, color: "#ADA093", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>{children}</div>;
}

function SliderRow({ label, value, min, max, step, onChange }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
}) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 10, color: "#ADA093", marginBottom: 3 }}>{label}</div>
      <div className="flex items-center gap-2">
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))} style={{ flex: 1, accentColor: "#e7551a" }} />
        <span className="font-mono" style={{ fontSize: 10, color: "#5C4A3A", width: 30, textAlign: "right" }}>{value.toFixed(2)}</span>
      </div>
    </div>
  );
}

function ToolButton({ onClick, disabled, active, title, children }: {
  onClick: () => void; disabled?: boolean; active?: boolean; title?: string; children: React.ReactNode;
}) {
  return (
    <button onClick={onClick} disabled={disabled} title={title}
      className="no-focus-ring flex h-8 w-8 items-center justify-center rounded-md transition disabled:opacity-40"
      style={{ background: "transparent", border: active ? "1px solid #e7551a" : "1px solid transparent",
        color: active ? "#e7551a" : "#5C4A3A", cursor: disabled ? "default" : "pointer" }}>
      {children}
    </button>
  );
}

function Divider() {
  return <div className="w-px self-stretch" style={{ background: "#E8DDD0" }} />;
}
