/**
 * PieceList — scrollable list in the workspace right panel.
 *
 * Each row: category, piece description, GLB ready indicator, hero/preview
 * badge, remove action. Uses fur-* tokens to match the furnishes_prod
 * workspace panel aesthetic.
 */

"use client";

import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import { cn } from "@/lib/utils/cn";
import type { PlacedPiece } from "@/lib/director/rd-native-schema";
import { StudioSectionLabel } from "@/components/studio-ui";
import { X } from "lucide-react";

export function PieceList() {
  const scene = useDirectorSceneStore((s) => s.scene);
  const pieces = useDirectorSceneStore((s) => s.pieces);
  const selectedPieceId = useDirectorSceneStore((s) => s.selectedPieceId);
  const selectPiece = useDirectorSceneStore((s) => s.selectPiece);
  const hoverPiece = useDirectorSceneStore((s) => s.hoverPiece);
  const removePiece = useDirectorSceneStore((s) => s.removePiece);

  if (!scene || scene.pieces.length === 0) return null;

  const items = Array.from(pieces.values());
  const heroCount = items.filter(
    (p) => p.generation_status === "hero_ready"
  ).length;
  const readyCount = items.filter(
    (p) =>
      p.generation_status === "preview_ready" ||
      p.generation_status === "hero_ready"
  ).length;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="px-3 pt-3 pb-2">
        <StudioSectionLabel
          meta={`${readyCount}/${items.length} ready · ${heroCount} hero`}
        >
          Pieces
        </StudioSectionLabel>
      </div>

      <ul className="flex-1 overflow-y-auto px-1 pb-2">
        {items.map((piece) => (
          <PieceRow
            key={piece.id}
            piece={piece}
            selected={selectedPieceId === piece.id}
            onSelect={() =>
              selectPiece(selectedPieceId === piece.id ? null : piece.id)
            }
            onHover={(on) => hoverPiece(on ? piece.id : null)}
            onRemove={() => removePiece(piece.id)}
          />
        ))}
      </ul>
    </div>
  );
}

function PieceRow({
  piece,
  selected,
  onSelect,
  onHover,
  onRemove,
}: {
  piece: PlacedPiece;
  selected: boolean;
  onSelect: () => void;
  onHover: (on: boolean) => void;
  onRemove: () => void;
}) {
  const status: "loading" | "preview" | "hero" =
    piece.generation_status === "hero_ready"
      ? "hero"
      : piece.generation_status === "preview_ready"
        ? "preview"
        : "loading";

  return (
    <li
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className={cn(
        "group relative flex cursor-pointer items-center gap-2 px-2 py-1.5 transition-colors",
        selected
          ? "bg-[var(--fur-accent-light)]"
          : "hover:bg-muted/60"
      )}
      onClick={onSelect}
    >
      {/* Left rail: selection indicator */}
      <span
        aria-hidden
        className={cn(
          "h-8 w-0.5 shrink-0 transition-colors",
          selected ? "bg-accent" : "bg-transparent"
        )}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-baseline gap-2">
          <span className="font-ui text-foreground truncate text-xs font-medium capitalize">
            {piece.category}
          </span>
          <span
            className={cn(
              "font-ui shrink-0 px-1 text-[9px] uppercase tracking-wider",
              status === "hero"
                ? "bg-accent text-accent-foreground"
                : status === "preview"
                  ? "border-border text-muted-foreground border"
                  : "border-border/60 text-muted-foreground/60 border"
            )}
          >
            {status}
          </span>
        </div>
        <span className="font-body text-muted-foreground line-clamp-1 text-[11px]">
          {piece.description}
        </span>
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        aria-label={`Remove ${piece.category}`}
        className="font-body text-muted-foreground hover:text-destructive shrink-0 p-1 opacity-0 transition-opacity group-hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}
