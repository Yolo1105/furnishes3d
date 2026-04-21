/**
 * SaveDialog — minimal modal that titles and saves the current scene.
 *
 * Uses POST /api/rooms which persists to ./data/rooms/*.json for now.
 * Will be swapped for your furnishes_prod `ProjectStudioRoomSave` flow
 * (via StudioSaveRoomDialog's existing payload builder) during integration.
 */

"use client";

import { useState } from "react";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { Button, Input, StudioSectionLabel } from "@/components/studio-ui";

type Props = {
  open: boolean;
  onClose: () => void;
};

export function SaveDialog({ open, onClose }: Props) {
  const scene = useDirectorSceneStore((s) => s.scene);
  const prompt = useDirectorSceneStore((s) => s.prompt);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; title: string } | null>(null);

  if (!open) return null;

  async function handleSave() {
    if (!scene || title.trim().length < 1) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          scene,
          prompt,
          environment: "morning",
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Save failed" }));
        setError(err.error ?? "Save failed");
        return;
      }
      const data = (await res.json()) as { id: string; title: string };
      setSaved(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  function close() {
    setTitle("");
    setError(null);
    setSaved(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30"
      onClick={close}
    >
      <div
        className="border-border bg-card w-full max-w-md border p-5 shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        {saved ? (
          <div className="space-y-3">
            <StudioSectionLabel>Saved</StudioSectionLabel>
            <p className="font-body text-sm">
              <span className="font-ui font-medium">{saved.title}</span> saved.
            </p>
            <p className="font-body text-muted-foreground text-[11px]">
              ID: <span className="font-mono">{saved.id}</span>
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" size="sm" onClick={close}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <StudioSectionLabel>Save this room</StudioSectionLabel>

            <div className="space-y-1">
              <label className="font-ui text-muted-foreground text-[10px] uppercase tracking-wider">
                Title
              </label>
              <Input
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && title.trim().length > 0) handleSave();
                  if (e.key === "Escape") close();
                }}
                placeholder="e.g. Japanese bedroom v2"
                disabled={saving}
              />
            </div>

            {scene && (
              <div className="font-body text-muted-foreground grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
                <span>Pieces</span>
                <span className="text-right tabular-nums">
                  {scene.pieces.length}
                </span>
                <span>Dimensions</span>
                <span className="text-right tabular-nums">
                  {scene.room.width_m.toFixed(1)} × {scene.room.depth_m.toFixed(1)} m
                </span>
                {scene.style?.name && (
                  <>
                    <span>Style</span>
                    <span className="text-right">{scene.style.name}</span>
                  </>
                )}
              </div>
            )}

            {error && (
              <div className="border-destructive/40 bg-destructive/5 text-destructive font-body border px-2 py-1.5 text-xs">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" size="sm" onClick={close} disabled={saving}>
                Cancel
              </Button>
              <Button
                variant="accent"
                size="sm"
                onClick={handleSave}
                disabled={saving || title.trim().length < 1}
              >
                {saving ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
