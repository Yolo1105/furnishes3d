"use client";

import { useProgress } from "@react-three/drei";

export function LoadingOverlay() {
  const { active, progress, item } = useProgress();
  if (!active) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 flex flex-col items-center justify-center gap-3"
      style={{ background: "rgba(253, 248, 243, 0.95)" }}
    >
      <div style={{ fontSize: 12, color: "#5C4A3A", fontWeight: 500 }}>
        Loading apartment…
      </div>
      <div style={{ width: 260, height: 3, background: "#E8DDD0", borderRadius: 2, overflow: "hidden" }}>
        <div
          style={{
            width: `${Math.round(progress)}%`,
            height: "100%",
            background: "#e7551a",
            transition: "width 0.2s",
          }}
        />
      </div>
      <div style={{ fontSize: 10, color: "#ADA093", fontVariantNumeric: "tabular-nums" }}>
        {Math.round(progress)}%{item ? ` · ${item.split("/").pop()}` : ""}
      </div>
    </div>
  );
}
