"use client";

/**
 * PromptComposer — left rail of the /generate page.
 * Textarea + quality/planning controls + example prompts + go button.
 */

import { useState } from "react";
import { useStore } from "@/lib/store";
import { useDesignStream } from "@/lib/director/useDesignStream";

const EXAMPLES = [
  "A cozy Japanese bedroom with a low platform bed, two walnut nightstands, a paper lantern, and a cream floor cushion",
  "A modern home office with a standing desk, ergonomic chair, bookshelf, and potted plant. Cool greys and matte black",
  "A mid-century living room with a walnut sofa, round coffee table, two accent chairs, and a vintage rug",
];

type Quality = "preview" | "hero";
type Planning = "fast" | "quality";

export function PromptComposer() {
  const [prompt, setPrompt] = useState("");
  const [quality, setQuality] = useState<Quality>("preview");
  const [planning, setPlanning] = useState<Planning>("fast");

  const { run, cancel } = useDesignStream();
  const status = useStore((s) => s.generationStatus);
  const stage = useStore((s) => s.generationStage);
  const error = useStore((s) => s.generationError);

  const isRunning = !["idle", "complete", "error"].includes(status);

  const handleRun = () => {
    if (!prompt.trim()) return;
    run(prompt.trim(), { quality, planning });
  };

  return (
    <div className="flex flex-col gap-3 p-4">
      <div>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
          Describe the room
        </label>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="A cozy Japanese bedroom with warm lighting…"
          rows={4}
          className="w-full rounded border border-[#E8DDD0] bg-white p-2 text-xs text-[#5C4A3A] focus:border-[#C4915A] focus:outline-none"
          disabled={isRunning}
        />
      </div>

      <div>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
          Examples
        </label>
        <div className="flex flex-col gap-1">
          {EXAMPLES.map((ex, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setPrompt(ex)}
              disabled={isRunning}
              className="rounded border border-[#E8DDD0] bg-white px-2 py-1.5 text-left text-[11px] text-[#5C4A3A] hover:bg-[#FDF8F3] disabled:opacity-50"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
          Quality
        </label>
        <div className="flex gap-1">
          {(["preview", "hero"] as const).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQuality(q)}
              disabled={isRunning}
              className={`flex-1 rounded border px-2 py-1 text-[11px] ${
                quality === q
                  ? "border-[#C4915A] bg-[#F0E1CD] text-[#5C4A3A]"
                  : "border-[#E8DDD0] bg-white text-[#8A7461]"
              }`}
            >
              {q === "preview" ? "Preview · ~5s/piece" : "Hero · ~45s/piece"}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-[10px] uppercase tracking-wider text-[#ADA093]">
          Planning
        </label>
        <div className="flex gap-1">
          {(["fast", "quality"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlanning(p)}
              disabled={isRunning}
              className={`flex-1 rounded border px-2 py-1 text-[11px] ${
                planning === p
                  ? "border-[#C4915A] bg-[#F0E1CD] text-[#5C4A3A]"
                  : "border-[#E8DDD0] bg-white text-[#8A7461]"
              }`}
            >
              {p === "fast" ? "Fast · 1 call" : "Quality · 3 agents"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2">
        {isRunning ? (
          <button
            type="button"
            onClick={cancel}
            className="flex-1 rounded bg-[#B85C4A] px-3 py-2 text-xs font-medium text-white"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={handleRun}
            disabled={!prompt.trim()}
            className="flex-1 rounded bg-[#C4915A] px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            Generate room
          </button>
        )}
      </div>

      {/* Status */}
      {status !== "idle" && (
        <div className="rounded border border-[#E8DDD0] bg-white p-2 text-[11px]">
          <div className="font-medium text-[#5C4A3A]">
            {status === "complete" ? "✓ Complete" : status === "error" ? "⚠ Error" : "…"}
          </div>
          {stage && <div className="text-[#8A7461]">{stage}</div>}
          {error && <div className="text-[#B85C4A]">{error}</div>}
        </div>
      )}

      {status === "complete" && (
        <>
          <a
            href="/"
            className="rounded border border-[#C4915A] bg-white px-3 py-2 text-center text-xs font-medium text-[#C4915A] hover:bg-[#FDF8F3]"
          >
            Open in viewer →
          </a>
          <RefineInStudioButton />
          <SaveAsProjectButton />
        </>
      )}
    </div>
  );
}

function RefineInStudioButton() {
  const handleClick = async () => {
    const { openInStudio } = await import("@/lib/bridge/sceneBridge");
    const { toast } = await import("sonner");
    if (openInStudio()) {
      toast.success("Sent to Studio for refinement");
      window.location.href = "/studio";
    } else {
      toast.info("Nothing to send yet");
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="rounded border border-[#C4915A] bg-white px-3 py-2 text-center text-xs font-medium text-[#C4915A] hover:bg-[#FDF8F3]"
    >
      Refine in Studio →
    </button>
  );
}

function SaveAsProjectButton() {
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const prompt = useStore((s) => s.currentPrompt);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { saveCurrentAsNewProject } = await import(
        "@/lib/projects/projectLifecycle"
      );
      // Use first 40 chars of prompt as project name
      const name = prompt.slice(0, 40) || "Generated room";
      const id = await saveCurrentAsNewProject(name);
      setSavedId(id);
    } catch (err) {
      console.error("Save failed", err);
    } finally {
      setSaving(false);
    }
  };

  if (savedId) {
    return (
      <div className="rounded border border-[#CFE9D4] bg-[#EEF9F0] px-3 py-2 text-center text-[11px] text-[#2F7A3D]">
        ✓ Saved as project (auto-saves on edit)
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleSave}
      disabled={saving}
      className="rounded border border-[#E8DDD0] bg-white px-3 py-2 text-xs font-medium text-[#5C4A3A] hover:bg-[#FDF8F3] disabled:opacity-50"
    >
      {saving ? "Saving…" : "Save as project"}
    </button>
  );
}
