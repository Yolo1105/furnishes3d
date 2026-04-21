"use client";

import { usePlannerStore } from "@/lib/store/planner-store";
import type { GenerationPhase } from "@/lib/store/arrangements-slice";

const STEPS: Array<{ key: GenerationPhase; label: string }> = [
  { key: "translate", label: "Translating requirements" },
  { key: "generate", label: "Generating candidates" },
  { key: "validate", label: "Validating constraints" },
  { key: "score", label: "Scoring" },
  { key: "finalize", label: "Finalizing" },
];

function stepStatus(
  currentPhase: GenerationPhase,
  stepKey: GenerationPhase,
): "pending" | "active" | "done" {
  const order: GenerationPhase[] = [
    "idle",
    "translate",
    "generate",
    "validate",
    "score",
    "finalize",
  ];
  const cur = order.indexOf(currentPhase);
  const step = order.indexOf(stepKey);
  if (cur < 0 || step < 0) return "pending";
  if (cur > step) return "done";
  if (cur === step) return "active";
  return "pending";
}

export function GenerationProgress() {
  const phase = usePlannerStore((s) => s.phase);
  const errorMessage = usePlannerStore((s) => s.errorMessage);

  const currentIdx = STEPS.findIndex((s) => s.key === phase);
  const progress =
    phase === "idle"
      ? 0
      : phase === "error"
      ? 1
      : ((Math.max(0, currentIdx) + 1) / STEPS.length);

  return (
    <div style={{ padding: "12px 14px" }}>
      {/* Progress bar */}
      <div
        className="flex items-center gap-2"
        style={{ marginBottom: 10 }}
      >
        <div
          style={{
            flex: 1,
            height: 4,
            background: "#F5ECE2",
            borderRadius: 2,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${progress * 100}%`,
              background: phase === "error" ? "#c82828" : "#e7551a",
              transition: "width 0.3s ease",
            }}
          />
        </div>
        <span
          className="font-mono"
          style={{
            fontSize: 10,
            color: "#ADA093",
            fontVariantNumeric: "tabular-nums",
            minWidth: 36,
            textAlign: "right",
          }}
        >
          {phase === "error" ? "error" : `${currentIdx + 1}/${STEPS.length}`}
        </span>
      </div>

      {/* Steps */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {STEPS.map((s) => {
          const status = stepStatus(phase, s.key);
          return (
            <div
              key={s.key}
              className="flex items-center gap-2 rounded"
              style={{
                padding: "4px 8px",
                fontSize: 11,
                color:
                  status === "active"
                    ? "#5C4A3A"
                    : status === "done"
                    ? "#8F7F6E"
                    : "#ADA093",
                background:
                  status === "active" ? "#FFF5ED" : "transparent",
                border: `1px solid ${
                  status === "active" ? "#EAC7A4" : "transparent"
                }`,
                fontWeight: status === "active" ? 500 : 400,
              }}
            >
              <StepIndicator status={status} />
              {s.label}
            </div>
          );
        })}
      </div>

      {errorMessage && (
        <div
          className="rounded"
          style={{
            marginTop: 10,
            padding: "8px 10px",
            fontSize: 11,
            color: "#c82828",
            background: "#FFF0F0",
            border: "1px solid #FFD0D0",
          }}
        >
          {errorMessage}
        </div>
      )}
    </div>
  );
}

function StepIndicator({
  status,
}: {
  status: "pending" | "active" | "done";
}) {
  const size = 8;
  if (status === "done") {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          background: "#2F7A3D",
          flexShrink: 0,
        }}
      />
    );
  }
  if (status === "active") {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          background: "#e7551a",
          boxShadow: "0 0 0 3px rgba(231,85,26,0.18)",
          flexShrink: 0,
        }}
      />
    );
  }
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        border: "1px solid #D6C8B8",
        background: "transparent",
        flexShrink: 0,
      }}
    />
  );
}
