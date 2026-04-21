/**
 * useArrangeRoom — client hook for the Arrange tab.
 *
 * Owns:
 *   - Room dimensions (width, depth, shape preset)
 *   - Environment preset (morning/studio/golden/night/clean)
 *   - Placed pieces (ids + positions)
 *   - Selected piece
 *   - "Re-solve with AI" action
 *
 * Mirrors furnishes_prod's use-arrange-room.ts but scoped to our
 * standalone catalog. Positions use (x, z) with room center at (0, 0).
 */

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type ArrangedPlacement,
  type CatalogPiece,
  type EnvPreset,
  type RoomShapeId,
} from "@/lib/studio/studio-types";
import {
  ROOM_SHAPE_PRESETS,
  canAddAnotherPiece,
  parseRoomDimensionInput,
} from "@/lib/studio/studio-types";
import {
  linearBackWallPlacement,
  resolveWithAI,
  buildLinearPlacements,
} from "@/lib/studio/arrange-math";

export type UseArrangeRoomReturn = {
  // Room
  roomShapeId: RoomShapeId;
  applyShapePreset: (id: RoomShapeId) => void;
  widthStr: string;
  setWidthStr: (s: string) => void;
  depthStr: string;
  setDepthStr: (s: string) => void;
  widthM: number;
  depthM: number;
  widthError: string | undefined;
  depthError: string | undefined;

  // Environment
  environment: EnvPreset;
  setEnvironment: (e: EnvPreset) => void;

  // Pieces
  placed: ArrangedPlacement[];
  canAddMore: boolean;
  addPiece: (pieceId: string) => { ok: boolean; reason?: string };
  removePiece: (pieceId: string) => void;
  selectedPieceId: string | null;
  selectPiece: (id: string | null) => void;
  reorderPiece: (from: number, to: number) => void;
  updatePiecePosition: (
    pieceId: string,
    x: number,
    z: number,
    rotationY?: number
  ) => void;

  // AI solver
  resolving: boolean;
  resolveReason: string | null;
  runResolve: (catalog: CatalogPiece[]) => Promise<void>;

  // Hydration
  hydrate: (snap: {
    roomShapeId: RoomShapeId;
    widthStr: string;
    depthStr: string;
    environment: EnvPreset;
    placedPieceIds: string[];
    selectedPieceId: string | null;
  }) => void;
};

export function useArrangeRoom(): UseArrangeRoomReturn {
  const [roomShapeId, setRoomShapeId] = useState<RoomShapeId>("square");
  const [widthStr, setWidthStr] = useState("4.0 m");
  const [depthStr, setDepthStr] = useState("4.0 m");
  const [environment, setEnvironment] = useState<EnvPreset>("morning");
  const [placed, setPlaced] = useState<ArrangedPlacement[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveReason, setResolveReason] = useState<string | null>(null);

  const wResult = parseRoomDimensionInput(widthStr);
  const dResult = parseRoomDimensionInput(depthStr);
  const widthM = wResult.ok ? wResult.meters : 4;
  const depthM = dResult.ok ? dResult.meters : 4;
  const widthError = wResult.ok ? undefined : wResult.error;
  const depthError = dResult.ok ? undefined : dResult.error;

  const applyShapePreset = useCallback((id: RoomShapeId) => {
    const preset = ROOM_SHAPE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setRoomShapeId(id);
    setWidthStr(`${preset.widthM.toFixed(1)} m`);
    setDepthStr(`${preset.depthM.toFixed(1)} m`);
  }, []);

  const canAddMore = canAddAnotherPiece(widthM, placed.length);

  const addPiece = useCallback(
    (pieceId: string): { ok: boolean; reason?: string } => {
      if (placed.some((p) => p.pieceId === pieceId)) {
        return { ok: false, reason: "Piece already placed" };
      }
      if (!wResult.ok || !dResult.ok) {
        return { ok: false, reason: "Fix room dimensions first" };
      }
      if (!canAddAnotherPiece(widthM, placed.length)) {
        return {
          ok: false,
          reason: "Room full — remove a piece or increase width",
        };
      }
      const idx = placed.length;
      const { x, z, rotationY } = linearBackWallPlacement({
        widthM,
        placedCount: idx + 1,
        orderIndex: idx,
      });
      setPlaced((prev) => [
        ...prev,
        { pieceId, orderIndex: idx, x, z, rotationY },
      ]);
      setSelectedPieceId(pieceId);
      return { ok: true };
    },
    [placed, wResult.ok, dResult.ok, widthM]
  );

  const removePiece = useCallback(
    (pieceId: string) => {
      setPlaced((prev) => {
        const next = prev.filter((p) => p.pieceId !== pieceId);
        // Re-flow the remaining pieces along the back wall
        return next.map((p, i) => {
          const { x, z, rotationY } = linearBackWallPlacement({
            widthM,
            placedCount: next.length,
            orderIndex: i,
          });
          return { ...p, orderIndex: i, x, z, rotationY };
        });
      });
      if (selectedPieceId === pieceId) setSelectedPieceId(null);
    },
    [widthM, selectedPieceId]
  );

  const reorderPiece = useCallback(
    (from: number, to: number) => {
      setPlaced((prev) => {
        if (from < 0 || to < 0 || from >= prev.length || to >= prev.length) {
          return prev;
        }
        const next = [...prev];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next.map((p, i) => {
          const { x, z, rotationY } = linearBackWallPlacement({
            widthM,
            placedCount: next.length,
            orderIndex: i,
          });
          return { ...p, orderIndex: i, x, z, rotationY };
        });
      });
    },
    [widthM]
  );

  const updatePiecePosition = useCallback(
    (pieceId: string, x: number, z: number, rotationY?: number) => {
      setPlaced((prev) =>
        prev.map((p) =>
          p.pieceId === pieceId
            ? { ...p, x, z, rotationY: rotationY ?? p.rotationY }
            : p
        )
      );
    },
    []
  );

  const runResolve = useCallback(
    async (catalog: CatalogPiece[]) => {
      if (placed.length === 0) return;
      const room = ROOM_SHAPE_PRESETS.find((p) => p.id === roomShapeId) ?? {
        id: roomShapeId,
        widthM,
        depthM,
        label: "Custom",
        dim: "",
      };
      const piecesInPlaced = placed
        .map((p) => catalog.find((c) => c.id === p.pieceId))
        .filter((c): c is CatalogPiece => !!c);

      setResolving(true);
      setResolveReason(null);
      try {
        const result = await resolveWithAI({
          pieces: piecesInPlaced,
          room,
          current: placed,
        });
        setPlaced(result.placements);
        if (result.reason) setResolveReason(result.reason);
      } finally {
        setResolving(false);
      }
    },
    [placed, roomShapeId, widthM, depthM]
  );

  const hydrate = useCallback(
    (snap: {
      roomShapeId: RoomShapeId;
      widthStr: string;
      depthStr: string;
      environment: EnvPreset;
      placedPieceIds: string[];
      selectedPieceId: string | null;
    }) => {
      setRoomShapeId(snap.roomShapeId);
      setWidthStr(snap.widthStr);
      setDepthStr(snap.depthStr);
      setEnvironment(snap.environment);
      // Re-compute positions for hydrated pieces using current room width
      const snapRoom =
        parseRoomDimensionInput(snap.widthStr).ok
          ? (parseRoomDimensionInput(snap.widthStr) as {
              ok: true;
              meters: number;
            }).meters
          : 4;
      setPlaced(
        buildLinearPlacements(snap.placedPieceIds, snapRoom).map((p) => ({
          ...p,
        }))
      );
      setSelectedPieceId(snap.selectedPieceId);
    },
    []
  );

  return {
    roomShapeId,
    applyShapePreset,
    widthStr,
    setWidthStr,
    depthStr,
    setDepthStr,
    widthM,
    depthM,
    widthError,
    depthError,
    environment,
    setEnvironment,
    placed,
    canAddMore,
    addPiece,
    removePiece,
    selectedPieceId,
    selectPiece: setSelectedPieceId,
    reorderPiece,
    updatePiecePosition,
    resolving,
    resolveReason,
    runResolve,
    hydrate,
  };
}
