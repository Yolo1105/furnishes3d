/**
 * RefineChat — natural-language refinement input.
 *
 * Uses the session-aware /api/advanced/refine/v2 endpoint so multi-turn
 * references ("that chair", "it") resolve correctly.
 *
 * Visible only when phase === "ready".
 */

"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { useAdvanced } from "@/hooks/use-advanced";
import { Button, Input, StudioSectionLabel } from "@/components/studio-ui";

export function RefineChat() {
  const phase = useDirectorSceneStore((s) => s.phase);
  const { refineV2, busy } = useAdvanced();

  const [instruction, setInstruction] = useState("");
  const [history, setHistory] = useState<
    { instruction: string; success: boolean; ts: number }[]
  >([]);

  if (phase !== "ready") return null;

  async function submit() {
    const text = instruction.trim();
    if (!text) return;
    const ok = await refineV2(text);
    setHistory((prev) => [
      { instruction: text, success: ok, ts: Date.now() },
      ...prev.slice(0, 4),
    ]);
    setInstruction("");
  }

  return (
    <div className="border-border border-t px-3 py-3">
      <StudioSectionLabel>Refine with words</StudioSectionLabel>

      <div className="flex gap-1.5">
        <Input
          type="text"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder='"move the bed left" · "remove that lamp"'
          className="text-xs"
          disabled={busy.refine}
        />
        <Button
          onClick={submit}
          disabled={busy.refine || !instruction.trim()}
          variant="accent"
          size="icon"
          aria-label="Apply refinement"
        >
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      {history.length > 0 && (
        <div className="mt-3">
          <StudioSectionLabel meta={`${history.length}`}>
            Recent
          </StudioSectionLabel>
          <ul className="flex flex-col gap-0.5">
            {history.map((h, i) => (
              <li
                key={`${h.ts}-${i}`}
                className={cn(
                  "font-body flex items-center gap-2 text-xs",
                  !h.success && "text-muted-foreground/60"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-1 w-1 shrink-0 rounded-full",
                    h.success ? "bg-accent" : "bg-destructive/60"
                  )}
                />
                <span className="truncate">{h.instruction}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="font-body text-muted-foreground/70 mt-2 text-[10px] italic">
        Context-aware — references resolve across turns.
      </div>
    </div>
  );
}
