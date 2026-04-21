/**
 * ExplainPanel — on-demand layout explanation from v2's ExplanationGenerator.
 *
 * Simple button + result dropdown. User clicks "Why this layout?", we
 * fire /api/explain, render:
 *
 *   - Summary (1-2 sentence overview)
 *   - Per-piece reasons (why is X at position Y?)
 *   - Rules that fired during placement
 *
 * Passive — doesn't mutate anything. Caching result per-scene via a
 * ref so repeated opens don't re-fetch unnecessarily.
 */

"use client";

import { useCallback, useRef, useState } from "react";
import { MessageCircleQuestion, Loader2, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { friendlyError } from "@/lib/utils/friendly-error";
import { StudioSectionLabel } from "@/components/studio-ui";
import type { AssembledScene } from "@/lib/director/rd-native-schema";

type ExplainResult = {
  summary?: string;
  per_piece?: Record<string, string>;
  rules_applied?: string[];
};

type Props = {
  scene: AssembledScene;
};

export function ExplainPanel({ scene }: Props) {
  const [result, setResult] = useState<ExplainResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<"rules" | "pieces" | null>(null);

  // Cache per-scene by piece-position fingerprint so a second open
  // doesn't refetch if the layout hasn't changed.
  const cachedKeyRef = useRef<string>("");

  const fetchExplanation = useCallback(async () => {
    const fingerprint = scene.pieces
      .map((p) => `${p.id}@${p.position.x.toFixed(1)},${p.position.y.toFixed(1)}`)
      .sort()
      .join(";");
    if (fingerprint === cachedKeyRef.current && result) return;

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/director/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene }),
      });
      const data = (await res.json()) as ExplainResult & { error?: string };
      if (!res.ok || data.error) {
        setError(data.error ?? `Request failed (${res.status})`);
        return;
      }
      cachedKeyRef.current = fingerprint;
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Explain failed");
    } finally {
      setLoading(false);
    }
  }, [scene, result]);

  return (
    <div className="border-border flex flex-col gap-2 border-b px-3 py-3">
      <StudioSectionLabel meta="reasoning" title="Explains why the current layout scored the way it did — which rules fired, which furniture placements helped or hurt, and what the solver considered.">
        <span className="inline-flex items-center gap-1">
          <MessageCircleQuestion className="h-2.5 w-2.5" />
          Why this layout?
        </span>
      </StudioSectionLabel>

      {!result && !loading && (
        <button
          type="button"
          onClick={fetchExplanation}
          className="font-ui border-accent hover:bg-accent/10 text-accent border px-2 py-1 text-[10px] uppercase tracking-wider"
        >
          Explain
        </button>
      )}

      {loading && (
        <div className="flex items-center gap-1.5 px-2 py-1.5">
          <Loader2 className="text-muted-foreground h-3 w-3 animate-spin" />
          <span className="font-body text-muted-foreground text-[10px]">
            Generating…
          </span>
        </div>
      )}

      {error && (
        <p className="font-body text-destructive text-[10px] italic">
          {friendlyError(error)}
        </p>
      )}

      {result && !loading && (
        <div className="flex flex-col gap-1.5">
          {result.summary && (
            <p className="font-body text-foreground text-[11px] leading-snug">
              {result.summary}
            </p>
          )}

          {result.per_piece && Object.keys(result.per_piece).length > 0 && (
            <Expander
              label={`Per-piece reasoning (${Object.keys(result.per_piece).length})`}
              open={expanded === "pieces"}
              onToggle={() =>
                setExpanded(expanded === "pieces" ? null : "pieces")
              }
            >
              <ul className="flex flex-col gap-1">
                {Object.entries(result.per_piece).map(([pid, reason]) => (
                  <li key={pid}>
                    <span className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
                      {pid}:
                    </span>{" "}
                    <span className="font-body text-foreground/80 text-[10px]">
                      {reason}
                    </span>
                  </li>
                ))}
              </ul>
            </Expander>
          )}

          {result.rules_applied && result.rules_applied.length > 0 && (
            <Expander
              label={`Rules fired (${result.rules_applied.length})`}
              open={expanded === "rules"}
              onToggle={() => setExpanded(expanded === "rules" ? null : "rules")}
            >
              <ul className="flex flex-col gap-0.5">
                {result.rules_applied.slice(0, 20).map((r, i) => (
                  <li
                    key={i}
                    className="font-body text-foreground/80 text-[10px]"
                  >
                    • {r}
                  </li>
                ))}
              </ul>
            </Expander>
          )}

          <button
            type="button"
            onClick={() => {
              cachedKeyRef.current = "";
              fetchExplanation();
            }}
            className="font-ui text-muted-foreground hover:text-foreground mt-0.5 self-end text-[9px] uppercase tracking-wider"
          >
            Refresh
          </button>
        </div>
      )}
    </div>
  );
}

function Expander({
  label,
  open,
  onToggle,
  children,
}: {
  label: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="border-border bg-muted/20 border">
      <button
        type="button"
        onClick={onToggle}
        className="font-ui text-muted-foreground hover:text-foreground flex w-full items-center justify-between px-2 py-1 text-[9px] uppercase tracking-wider"
      >
        <span>{label}</span>
        <ChevronDown
          className={cn("h-2.5 w-2.5 transition-transform", open && "rotate-180")}
        />
      </button>
      {open && <div className="border-border border-t px-2 py-1.5">{children}</div>}
    </div>
  );
}
