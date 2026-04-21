/**
 * CatalogPiecePicker — scrollable grid of the user's generated pieces.
 *
 * Clicking a piece calls `onPick(id)`. Already-placed pieces show a filled
 * dot and "placed" label. Out-of-catalog pieces (fetch failed) show a
 * subtle empty state.
 */

"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils/cn";
import type { CatalogPiece } from "@/lib/studio/studio-types";
import { StudioSectionLabel } from "@/components/studio-ui";

type Props = {
  placedIds: Set<string>;
  onPick: (piece: CatalogPiece) => void;
  onCatalogLoaded?: (catalog: CatalogPiece[]) => void;
};

export function CatalogPiecePicker({
  placedIds,
  onPick,
  onCatalogLoaded,
}: Props) {
  const [pieces, setPieces] = useState<CatalogPiece[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/pieces?limit=48", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { pieces: CatalogPiece[] };
        if (!cancelled) {
          setPieces(data.pieces);
          onCatalogLoaded?.(data.pieces);
        }
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Failed to load");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [onCatalogLoaded]);

  if (error) {
    return (
      <div>
        <StudioSectionLabel>Your pieces</StudioSectionLabel>
        <p className="font-body text-destructive text-[11px]">{error}</p>
      </div>
    );
  }

  if (pieces === null) {
    return (
      <div>
        <StudioSectionLabel>Your pieces</StudioSectionLabel>
        <p className="font-body text-muted-foreground text-[11px] italic">
          Loading…
        </p>
      </div>
    );
  }

  if (pieces.length === 0) {
    return (
      <div>
        <StudioSectionLabel>Your pieces</StudioSectionLabel>
        <p className="font-body text-muted-foreground text-[11px] italic">
          No pieces yet. Go to the <b>Pieces</b> tab to create some, then
          come back here to arrange them.
        </p>
      </div>
    );
  }

  return (
    <div>
      <StudioSectionLabel meta={`${pieces.length}`}>
        Your pieces
      </StudioSectionLabel>

      <div className="grid grid-cols-2 gap-1.5">
        {pieces.map((p) => {
          const placed = placedIds.has(p.id);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => !placed && onPick(p)}
              disabled={placed || !p.providerGlbUrl}
              className={cn(
                "relative flex aspect-square w-full flex-col items-start overflow-hidden border text-left transition-colors",
                placed
                  ? "border-accent opacity-50 cursor-default"
                  : "border-border hover:border-accent/50",
                !p.providerGlbUrl && "opacity-40"
              )}
              title={p.title}
            >
              {p.providerImageUrl ? (
                <Image
                  src={p.providerImageUrl}
                  alt={p.title}
                  fill
                  sizes="120px"
                  className="object-cover"
                  unoptimized
                />
              ) : (
                <div className="bg-muted flex h-full w-full items-center justify-center">
                  <span className="font-ui text-muted-foreground text-[9px] uppercase tracking-wider">
                    no image
                  </span>
                </div>
              )}

              {placed && (
                <span className="bg-accent text-accent-foreground font-ui pointer-events-none absolute top-1 right-1 px-1 text-[8px] uppercase tracking-wider">
                  placed
                </span>
              )}

              <div className="bg-card/80 font-body pointer-events-none absolute inset-x-0 bottom-0 px-1 py-0.5 text-[9px]">
                <span className="block truncate">{p.title}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
