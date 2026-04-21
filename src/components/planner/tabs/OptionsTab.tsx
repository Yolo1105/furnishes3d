"use client";

import { Sparkles, RefreshCw, PlayCircle, X } from "lucide-react";
import { toast } from "sonner";
import { usePlannerStore } from "@/lib/store/planner-store";
import {
  generateArrangements,
  applyCandidateAnimated,
} from "@/lib/ai-planner/generateArrangements";
import { OptionCard } from "../OptionCard";
import { GenerationProgress } from "../GenerationProgress";

export function OptionsTab() {
  const candidates = usePlannerStore((s) => s.candidates);
  const selectedCandidateId = usePlannerStore(
    (s) => s.selectedCandidateId,
  );
  const setSelectedCandidate = usePlannerStore(
    (s) => s.setSelectedCandidate,
  );
  const status = usePlannerStore((s) => s.status);
  const clearCandidates = usePlannerStore((s) => s.clearCandidates);

  const isGenerating = status === "generating";

  const handleGenerate = async () => {
    if (isGenerating) return;
    const result = await generateArrangements();
    if (!result.ok && result.error) {
      toast.error(result.error);
    } else if (result.ok) {
      toast.success("Generated arrangements");
    }
  };

  const handleApply = () => {
    const selected = candidates.find(
      (c) => c.id === selectedCandidateId,
    );
    if (!selected) return;
    applyCandidateAnimated(selected, 700);
    toast.success(`Applied: ${selected.name}`);
  };

  // ── Empty state ─────────────────────────────────────────────────────
  if (!isGenerating && candidates.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <div
          className="flex h-full flex-col items-center justify-center text-center"
          style={{ padding: 32 }}
        >
          <Sparkles
            className="h-6 w-6"
            style={{ color: "#e7551a", marginBottom: 10 }}
          />
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: "#5C4A3A",
              marginBottom: 6,
            }}
          >
            No arrangements yet
          </div>
          <div
            style={{
              fontSize: 11,
              color: "#ADA093",
              lineHeight: 1.5,
              maxWidth: 220,
              marginBottom: 14,
            }}
          >
            Generate a set of candidate layouts using your current
            requirements.
          </div>
          <button
            onClick={handleGenerate}
            className="no-focus-ring flex items-center gap-2 rounded transition"
            style={{
              padding: "8px 14px",
              fontSize: 11,
              fontWeight: 600,
              color: "#FDF8F3",
              background: "#e7551a",
              border: "1px solid #e7551a",
              cursor: "pointer",
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate arrangements
          </button>
        </div>
      </div>
    );
  }

  // ── Generating state ────────────────────────────────────────────────
  if (isGenerating) {
    return (
      <div className="flex h-full flex-col">
        <div
          className="border-b"
          style={{ padding: "10px 14px", borderColor: "#E8DDD0" }}
        >
          <div
            style={{ fontSize: 11, fontWeight: 600, color: "#5C4A3A" }}
          >
            Generating…
          </div>
          <div
            style={{
              fontSize: 10,
              color: "#ADA093",
              marginTop: 2,
            }}
          >
            Using your current requirements and priorities.
          </div>
        </div>
        <GenerationProgress />
      </div>
    );
  }

  // ── Populated state ─────────────────────────────────────────────────
  const selected = candidates.find((c) => c.id === selectedCandidateId);

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="flex items-center justify-between border-b"
        style={{ padding: "10px 14px", borderColor: "#E8DDD0" }}
      >
        <div>
          <div
            style={{ fontSize: 11, fontWeight: 600, color: "#5C4A3A" }}
          >
            {candidates.length} option{candidates.length === 1 ? "" : "s"}
          </div>
          <div style={{ fontSize: 10, color: "#ADA093", marginTop: 2 }}>
            Sorted by score.
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={handleGenerate}
            disabled={isGenerating}
            className="no-focus-ring flex items-center gap-1 rounded hover:bg-[#F5ECE2]"
            title="Regenerate"
            style={{
              padding: "4px 8px",
              fontSize: 10,
              fontWeight: 500,
              color: "#5C4A3A",
              background: "transparent",
              border: "1px solid #E8DDD0",
              cursor: "pointer",
            }}
          >
            <RefreshCw className="h-3 w-3" />
            Regenerate
          </button>
          <button
            onClick={() => clearCandidates()}
            className="no-focus-ring rounded hover:bg-[#F5ECE2]"
            title="Clear options"
            style={{
              padding: 4,
              color: "#ADA093",
              background: "transparent",
              border: "none",
              cursor: "pointer",
            }}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* List */}
      <div
        className="panel-scroll flex-1 overflow-y-auto"
        style={{ padding: "8px 10px" }}
      >
        {candidates.map((c) => (
          <OptionCard
            key={c.id}
            candidate={c}
            selected={c.id === selectedCandidateId}
            onClick={() => setSelectedCandidate(c.id)}
          />
        ))}
      </div>

      {/* Apply */}
      {selected && (
        <div
          className="border-t"
          style={{ padding: "10px 14px", borderColor: "#E8DDD0" }}
        >
          <button
            onClick={handleApply}
            className="no-focus-ring flex w-full items-center justify-center gap-2 rounded transition"
            style={{
              padding: "8px 10px",
              fontSize: 12,
              fontWeight: 600,
              color: "#FDF8F3",
              background: "#e7551a",
              border: "1px solid #e7551a",
              cursor: "pointer",
            }}
          >
            <PlayCircle className="h-3.5 w-3.5" />
            Apply "{selected.name}"
          </button>
          <div
            style={{
              marginTop: 4,
              fontSize: 10,
              color: "#ADA093",
              textAlign: "center",
            }}
          >
            Animated move · Undo reverts in one step.
          </div>
        </div>
      )}
    </div>
  );
}
