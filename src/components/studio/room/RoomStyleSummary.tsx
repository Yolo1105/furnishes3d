/**
 * StyleSummary — compact style-bible panel in the left rail.
 * Shows palette, materials, lighting, mood as discovered by Claude.
 */

"use client";

import Image from "next/image";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { StudioSectionLabel } from "@/components/studio-ui";

export function StyleSummary() {
  const scene = useDirectorSceneStore((s) => s.scene);
  if (!scene) return null;

  const { style } = scene;
  const palette = [
    { label: "Walls", hex: style.palette.walls },
    { label: "Accent", hex: style.palette.accent },
    ...(style.palette.floor_tint
      ? [{ label: "Floor", hex: style.palette.floor_tint }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <StudioSectionLabel meta={style.name}>Style</StudioSectionLabel>

      {/* Palette swatches */}
      <div className="flex flex-col gap-1.5">
        {palette.map((c) => (
          <div
            key={c.label}
            className="flex items-center gap-2 text-xs"
          >
            <span
              aria-hidden
              className="border-border h-4 w-4 shrink-0 border"
              style={{ backgroundColor: c.hex }}
            />
            <span className="font-ui text-muted-foreground w-14 shrink-0 text-[10px] uppercase tracking-wider">
              {c.label}
            </span>
            <span className="font-body text-foreground/80 font-mono text-[11px] tabular-nums">
              {c.hex.toUpperCase()}
            </span>
          </div>
        ))}
      </div>

      {/* Materials + lighting + mood */}
      <div className="border-border flex flex-col gap-2 border-t pt-2.5">
        {Object.entries(style.materials).length > 0 && (
          <StyleRow
            label="Materials"
            value={Object.values(style.materials).slice(0, 3).join(" · ")}
          />
        )}
        <StyleRow label="Lighting" value={style.lighting} />
        <StyleRow label="Mood" value={style.mood} />
      </div>

      {/* Reference image if available */}
      {scene.reference_image_url && (
        <div className="border-border border-t pt-3">
          <StudioSectionLabel>Reference</StudioSectionLabel>
          <div className="border-border bg-muted relative aspect-video w-full overflow-hidden border">
            <Image
              src={scene.reference_image_url}
              alt="Style anchor"
              fill
              sizes="260px"
              className="object-cover"
              unoptimized
            />
          </div>
        </div>
      )}
    </div>
  );
}

function StyleRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className="font-ui text-muted-foreground w-14 shrink-0 text-[10px] uppercase tracking-wider">
        {label}
      </span>
      <span className="font-body text-foreground/80 flex-1">{value}</span>
    </div>
  );
}
