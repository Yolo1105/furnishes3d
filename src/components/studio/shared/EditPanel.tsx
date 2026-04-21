/**
 * EditPanel — shown when a piece is selected. Lets the user regenerate,
 * swap, edit the description, or remove the piece.
 *
 * Lives in the right workspace panel below PieceList.
 */

"use client";

import { useEffect, useState } from "react";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";
import {
  Button,
  StudioSectionLabel,
  Textarea,
} from "@/components/studio-ui";

export function EditPanel() {
  const selectedPieceId = useDirectorSceneStore((s) => s.selectedPieceId);
  const pieces = useDirectorSceneStore((s) => s.pieces);
  const selectPiece = useDirectorSceneStore((s) => s.selectPiece);
  const removePiece = useDirectorSceneStore((s) => s.removePiece);

  const piece = selectedPieceId ? pieces.get(selectedPieceId) : null;
  const [description, setDescription] = useState(piece?.description ?? "");
  const [busy, setBusy] = useState(false);

  // Sync local description when selection changes
  useEffect(() => {
    setDescription(piece?.description ?? "");
  }, [piece?.id, piece?.description]);

  if (!piece) return null;

  async function regenerate() {
    if (!piece) return;
    setBusy(true);
    try {
      const res = await fetch("/api/generate-asset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          piece_id: piece.id,
          description,
          tier: "hero",
        }),
      });
      if (!res.ok) {
        console.error("Regenerate failed", await res.text());
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-border border-t px-3 py-3">
      <div className="flex items-baseline justify-between">
        <StudioSectionLabel>Edit</StudioSectionLabel>
        <span className="font-ui text-muted-foreground text-[10px] uppercase tracking-wider">
          {piece.category}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe this piece…"
          rows={3}
          className="min-h-[72px] text-xs"
        />

        <div className="flex items-center gap-1.5">
          <Button
            onClick={regenerate}
            disabled={busy || description.trim().length < 3}
            variant="accent"
            size="sm"
            className="flex-1"
          >
            {busy ? "Regenerating…" : "Regenerate"}
          </Button>
          <Button
            onClick={() => {
              removePiece(piece.id);
              selectPiece(null);
            }}
            variant="secondary"
            size="sm"
          >
            Remove
          </Button>
        </div>

        <div className="border-border font-body text-muted-foreground mt-1 grid grid-cols-2 gap-x-3 gap-y-1 border-t pt-2 text-[10px]">
          <span>Position</span>
          <span className="font-mono text-right tabular-nums">
            ({piece.position.x.toFixed(2)}, {piece.position.y.toFixed(2)})
          </span>
          <span>Dimensions</span>
          <span className="font-mono text-right tabular-nums">
            {piece.dimensions.length.toFixed(1)} ×{" "}
            {piece.dimensions.width.toFixed(1)} ×{" "}
            {piece.dimensions.height.toFixed(1)} m
          </span>
          <span>Rotation</span>
          <span className="font-mono text-right tabular-nums">
            {((piece.rotation.z_angle * 180) / Math.PI).toFixed(0)}°
          </span>
        </div>
      </div>
    </div>
  );
}
