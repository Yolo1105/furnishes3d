/**
 * PieceFilmstrip — horizontal thumbnails of session pieces.
 *
 * Rendered in the bottom action strip of the Generate tab. Each thumb:
 *   - Shows 2D image if imageUrl is set
 *   - Model tag badge (HNY / MSH / TRP / S3D)
 *   - Variant flag if sourcePieceId is present
 *   - Error badge on failed runs
 *
 * Click to set activeKey (which drives the center inspect viewer).
 */

"use client";

import Image from "next/image";
import { cn } from "@/lib/utils/cn";
import { MESH_MODEL_META, type FilmRow } from "@/lib/studio/studio-types";

type Props = {
  rows: FilmRow[];
  activeKey: string;
  onSelect: (key: string) => void;
  onRemove: (key: string) => void;
};

export function PieceFilmstrip({ rows, activeKey, onSelect, onRemove }: Props) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {rows.length === 0 && (
        <div className="font-body text-muted-foreground px-2 py-1.5 text-[11px] italic">
          Pieces you generate this session appear here.
        </div>
      )}
      {rows.map((row) => (
        <FilmTile
          key={row.key}
          row={row}
          active={activeKey === row.key}
          onSelect={() => onSelect(row.key)}
          onRemove={() => onRemove(row.key)}
        />
      ))}
    </div>
  );
}

function FilmTile({
  row,
  active,
  onSelect,
  onRemove,
}: {
  row: FilmRow;
  active: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={onSelect}
        disabled={row.status === "generating"}
        className={cn(
          "border relative h-16 w-16 overflow-hidden",
          active ? "border-accent" : "border-border hover:border-accent/50",
          row.status === "generating" && "opacity-60",
          row.status === "error" && "border-destructive/50"
        )}
      >
        {row.imageUrl ? (
          <Image
            src={row.imageUrl}
            alt=""
            width={64}
            height={64}
            className="h-full w-full object-cover"
            sizes="64px"
            unoptimized
          />
        ) : (
          <div className="bg-muted h-full w-full" />
        )}

        {row.status === "generating" && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="font-ui bg-card/80 px-1 text-[8px] uppercase tracking-wider">
              …
            </span>
          </div>
        )}

        {/* Model tag */}
        <span
          aria-hidden
          className="font-ui bg-card/90 text-foreground pointer-events-none absolute bottom-0.5 left-0.5 px-1 text-[7px] uppercase tracking-wider"
        >
          {MESH_MODEL_META[row.model].tag}
        </span>

        {/* Badge number */}
        <span
          aria-hidden
          className="font-ui bg-card/90 text-muted-foreground pointer-events-none absolute right-0.5 bottom-0.5 px-1 text-[7px] tabular-nums"
        >
          {String(row.badge).padStart(2, "0")}
        </span>

        {/* Variant flag */}
        {row.sourcePieceId && (
          <span
            aria-hidden
            className="bg-accent text-accent-foreground font-ui pointer-events-none absolute top-0.5 right-0.5 px-1 text-[7px] uppercase tracking-wider"
          >
            V
          </span>
        )}

        {/* Error */}
        {row.status === "error" && (
          <div className="bg-destructive/80 absolute inset-x-0 top-0 py-0.5">
            <span className="font-ui text-destructive-foreground text-[7px] uppercase tracking-wider">
              error
            </span>
          </div>
        )}
      </button>

      {row.status !== "generating" && (
        <button
          onClick={onRemove}
          aria-label="Remove from filmstrip"
          className="bg-card/80 hover:bg-card text-muted-foreground hover:text-destructive border-border absolute -top-1 -right-1 h-4 w-4 border text-[10px] leading-none"
        >
          ×
        </button>
      )}
    </div>
  );
}
