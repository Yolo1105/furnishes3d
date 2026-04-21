"use client";

// Floating dimension labels over each visible furniture item.
// Uses drei's <Html> (already installed) positioned at the item's center
// with a small offset above the floor so the label sits on top of the mesh.

import { Html } from "@react-three/drei";
import { useStore } from "@/lib/store";

export function DimensionLabels() {
  const furniture = useStore((s) => s.furniture);

  return (
    <group>
      {furniture.map((f) => {
        if (!f.visible || f.isHidden) return null;
        const labelY = f.y + f.height + 0.1;
        const text = `${f.width.toFixed(2)} × ${f.depth.toFixed(2)} m`;
        return (
          <Html
            key={f.id}
            position={[f.x, labelY, f.z]}
            center
            distanceFactor={8}
            occlude={false}
            style={{ pointerEvents: "none", userSelect: "none" }}
          >
            <div
              style={{
                background: "rgba(253, 248, 243, 0.92)",
                border: "1px solid #E8DDD0",
                borderRadius: 4,
                padding: "2px 6px",
                fontSize: 10,
                fontWeight: 500,
                color: "#5C4A3A",
                fontFamily:
                  "'Plus Jakarta Sans', Inter, system-ui, -apple-system, sans-serif",
                whiteSpace: "nowrap",
                fontVariantNumeric: "tabular-nums",
                boxShadow: "0 1px 3px rgba(0,0,0,0.08)",
              }}
            >
              {text}
            </div>
          </Html>
        );
      })}
    </group>
  );
}
