"use client";

import { BookOpen, MessageSquare, MinusCircle, Sparkles } from "lucide-react";
import { useStore } from "@/lib/store";
import { usePlannerStore } from "@/lib/store/planner-store";
import type { ScoredCandidate } from "@/lib/store/arrangements-slice";
import { EmptyState } from "@/components/shared/StateDisplays";

export function ExplainTab() {
  const candidates = usePlannerStore((s) => s.candidates);
  const selectedId = usePlannerStore((s) => s.selectedCandidateId);
  const setSelectedCandidate = usePlannerStore(
    (s) => s.setSelectedCandidate,
  );
  const furniture = useStore((s) => s.furniture);
  const selectItemInScene = useStore((s) => s.selectItem);

  const selected = candidates.find((c) => c.id === selectedId) ?? null;

  // ── Empty state ────────────────────────────────────────────────────
  if (!selected) {
    return (
      <EmptyState
        icon={<BookOpen className="h-6 w-6" />}
        title="Nothing to explain yet"
        description="Generate arrangements in the Options tab, then pick one to see its reasoning here."
      />
    );
  }

  // Helper — turn a furniture id into its human label.
  const labelFor = (id: string): string => {
    const f = furniture.find((x) => x.id === id);
    return f?.label ?? id;
  };

  // Only show per-item reasoning entries for items we can find in the
  // scene, so stale IDs don't clutter the list.
  const perItem = (selected.perItemReasoning ?? []).filter((r) =>
    furniture.some((f) => f.id === r.itemId),
  );

  // Browse neighbours for prev/next navigation.
  const index = candidates.findIndex((c) => c.id === selected.id);
  const prevId =
    index > 0 ? candidates[index - 1].id : null;
  const nextId =
    index >= 0 && index < candidates.length - 1
      ? candidates[index + 1].id
      : null;

  return (
    <div className="flex h-full flex-col">
      {/* Header: candidate name + score + browse arrows */}
      <div
        className="border-b"
        style={{ padding: "12px 14px", borderColor: "#E8DDD0" }}
      >
        <div
          className="flex items-baseline justify-between"
          style={{ marginBottom: 4 }}
        >
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "#5C4A3A",
            }}
          >
            {selected.name}
          </span>
          <span
            className="font-mono"
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: scoreColor(selected.overallScore),
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {selected.overallScore}
          </span>
        </div>
        {selected.tags.length > 0 && (
          <div className="flex flex-wrap gap-1" style={{ marginTop: 4 }}>
            {selected.tags.map((t) => (
              <span
                key={t}
                className="rounded"
                style={{
                  padding: "1px 6px",
                  fontSize: 9,
                  fontWeight: 500,
                  color: "#5C4A3A",
                  background: "#F5ECE2",
                  border: "1px solid #E8DDD0",
                }}
              >
                {t}
              </span>
            ))}
          </div>
        )}
        {candidates.length > 1 && (
          <div
            className="flex items-center justify-between"
            style={{ marginTop: 8, fontSize: 10 }}
          >
            <button
              onClick={() => prevId && setSelectedCandidate(prevId)}
              disabled={!prevId}
              className="no-focus-ring rounded"
              style={{
                padding: "2px 6px",
                color: prevId ? "#5C4A3A" : "#D6C8B8",
                background: "transparent",
                border: "1px solid #E8DDD0",
                cursor: prevId ? "pointer" : "not-allowed",
              }}
            >
              ← Prev
            </button>
            <span style={{ color: "#ADA093" }}>
              {index + 1} / {candidates.length}
            </span>
            <button
              onClick={() => nextId && setSelectedCandidate(nextId)}
              disabled={!nextId}
              className="no-focus-ring rounded"
              style={{
                padding: "2px 6px",
                color: nextId ? "#5C4A3A" : "#D6C8B8",
                background: "transparent",
                border: "1px solid #E8DDD0",
                cursor: nextId ? "pointer" : "not-allowed",
              }}
            >
              Next →
            </button>
          </div>
        )}
      </div>

      {/* Body */}
      <div
        className="panel-scroll flex-1 overflow-y-auto"
        style={{ padding: "12px 14px" }}
      >
        {/* Why this layout */}
        <Section
          icon={<Sparkles className="h-3 w-3" style={{ color: "#e7551a" }} />}
          title="Why this layout"
        >
          <p
            style={{
              fontSize: 12,
              color: "#5C4A3A",
              lineHeight: 1.55,
            }}
          >
            {selected.rationale}
          </p>
        </Section>

        {/* Item reasoning */}
        {perItem.length > 0 && (
          <Section
            icon={
              <MessageSquare
                className="h-3 w-3"
                style={{ color: "#e7551a" }}
              />
            }
            title="Item reasoning"
          >
            {perItem.map((row) => (
              <div key={row.itemId} style={{ marginBottom: 10 }}>
                <button
                  onClick={() => selectItemInScene(row.itemId)}
                  className="no-focus-ring"
                  title="Select in 3D scene"
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#5C4A3A",
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    marginBottom: 3,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  {labelFor(row.itemId)}
                </button>
                <ul
                  style={{
                    listStyle: "none",
                    padding: 0,
                    margin: 0,
                  }}
                >
                  {row.reasons.map((r, i) => (
                    <li
                      key={i}
                      className="flex gap-1.5"
                      style={{
                        fontSize: 11,
                        color: "#8F7F6E",
                        lineHeight: 1.5,
                        padding: "1px 0",
                      }}
                    >
                      <span
                        style={{
                          color: "#e7551a",
                          flexShrink: 0,
                        }}
                      >
                        •
                      </span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Section>
        )}

        {/* Moves summary (derived from candidate.moves, always available) */}
        {selected.moves.length > 0 && (
          <Section
            icon={
              <BookOpen
                className="h-3 w-3"
                style={{ color: "#e7551a" }}
              />
            }
            title={`Moves (${selected.moves.length})`}
          >
            {selected.moves.slice(0, 12).map((m) => {
              const f = furniture.find((x) => x.id === m.id);
              if (!f) return null;
              const dx = m.x - f.x;
              const dz = m.z - f.z;
              const dist = Math.hypot(dx, dz);
              const rotated =
                m.rotation !== undefined && m.rotation !== f.rotation;
              return (
                <div
                  key={m.id}
                  className="flex items-baseline justify-between"
                  style={{
                    fontSize: 11,
                    color: "#5C4A3A",
                    padding: "2px 0",
                  }}
                >
                  <span className="truncate" style={{ marginRight: 8 }}>
                    {f.label}
                  </span>
                  <span
                    className="font-mono flex-shrink-0"
                    style={{
                      fontSize: 10,
                      color: "#ADA093",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    Δ {dist.toFixed(2)} m
                    {rotated && ` · rot ${m.rotation}°`}
                  </span>
                </div>
              );
            })}
            {selected.moves.length > 12 && (
              <div
                style={{
                  fontSize: 10,
                  color: "#ADA093",
                  marginTop: 4,
                  fontStyle: "italic",
                }}
              >
                +{selected.moves.length - 12} more
              </div>
            )}
          </Section>
        )}

        {/* Why not */}
        {selected.whyNot && (
          <Section
            icon={
              <MinusCircle
                className="h-3 w-3"
                style={{ color: "#B04A2A" }}
              />
            }
            title="Tradeoffs"
            variant="muted"
          >
            <p
              style={{
                fontSize: 11,
                color: "#8F7F6E",
                lineHeight: 1.55,
              }}
            >
              {selected.whyNot}
            </p>
          </Section>
        )}

        {/* Active score dimensions */}
        <Section
          icon={
            <Sparkles className="h-3 w-3" style={{ color: "#e7551a" }} />
          }
          title="Score breakdown"
        >
          {selected.dimensionScores
            .filter((d) => d.active)
            .map((d) => (
              <ScoreRow key={d.key} label={d.label} score={d.score} />
            ))}
        </Section>
      </div>
    </div>
  );
}

// ─── Subcomponents ────────────────────────────────────────────────────

function Section({
  icon,
  title,
  variant,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  variant?: "muted";
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        marginBottom: 16,
        paddingBottom: 12,
        borderBottom: "1px solid #F5ECE2",
      }}
    >
      <div
        className="flex items-center gap-1.5"
        style={{ marginBottom: 6 }}
      >
        {icon}
        <span
          style={{
            fontSize: 10,
            fontWeight: 600,
            color: variant === "muted" ? "#8F7F6E" : "#5C4A3A",
            textTransform: "uppercase",
            letterSpacing: "0.05em",
          }}
        >
          {title}
        </span>
      </div>
      {children}
    </div>
  );
}

function ScoreRow({ label, score }: { label: string; score: number }) {
  return (
    <div style={{ padding: "3px 0" }}>
      <div className="flex items-baseline justify-between">
        <span style={{ fontSize: 11, color: "#5C4A3A" }}>{label}</span>
        <span
          className="font-mono"
          style={{
            fontSize: 11,
            color: "#5C4A3A",
            fontVariantNumeric: "tabular-nums",
            fontWeight: 500,
          }}
        >
          {score}
        </span>
      </div>
      <div
        style={{
          height: 3,
          marginTop: 3,
          background: "#F5ECE2",
          borderRadius: 2,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${score}%`,
            background: scoreColor(score),
            transition: "width 0.3s ease",
          }}
        />
      </div>
    </div>
  );
}

function scoreColor(score: number): string {
  if (score >= 75) return "#2F7A3D";
  if (score >= 50) return "#e7551a";
  if (score >= 25) return "#B04A2A";
  return "#c82828";
}
