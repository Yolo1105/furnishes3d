/**
 * ArrangeLeftPanel — left rail of the Arrange tab.
 *
 * Sections: Room shape + dims, Environment, Your pieces, Re-solve CTA.
 * Uses ported studio primitives to match furnishes_prod's Arrange tab.
 */

"use client";

import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import {
  Button,
  Input,
  SegmentedControl,
  StudioSectionLabel,
} from "@/components/studio-ui";
import {
  ENV_HINTS,
  ENV_PRESET_ORDER,
  ROOM_SHAPE_PRESETS,
  type CatalogPiece,
  type EnvPreset,
  type RoomShapeId,
} from "@/lib/studio/studio-types";
import { CatalogPiecePicker } from "./CatalogPiecePicker";

type Props = {
  // Room
  roomShapeId: RoomShapeId;
  onApplyShapePreset: (id: RoomShapeId) => void;
  widthStr: string;
  onWidthStrChange: (s: string) => void;
  depthStr: string;
  onDepthStrChange: (s: string) => void;
  widthError?: string;
  depthError?: string;
  // Env
  environment: EnvPreset;
  onEnvironmentChange: (e: EnvPreset) => void;
  // Catalog
  placedIds: Set<string>;
  onPickPiece: (piece: CatalogPiece) => void;
  onCatalogLoaded: (catalog: CatalogPiece[]) => void;
  // AI solve
  resolving: boolean;
  onResolve: () => void;
  canResolve: boolean;
  resolveReason: string | null;
};

export function ArrangeLeftPanel(props: Props) {
  return (
    <div className="flex flex-col gap-5">
      {/* Room shape + dims */}
      <section>
        <StudioSectionLabel>Room</StudioSectionLabel>
        <p className="font-body text-muted-foreground mb-2 text-[11px]">
          Shape presets fill width and depth — edit values freely.
        </p>

        <div className="grid grid-cols-2 gap-1.5">
          {ROOM_SHAPE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => props.onApplyShapePreset(p.id)}
              className={cn(
                "border flex flex-col items-start gap-0 px-2 py-2 text-left text-[11px] transition-colors",
                props.roomShapeId === p.id
                  ? "border-accent bg-[var(--fur-accent-light)] text-foreground"
                  : "border-border bg-muted/40 text-muted-foreground hover:text-foreground hover:border-accent/40"
              )}
            >
              <span className="font-ui text-xs font-medium">{p.label}</span>
              <span className="font-body text-[10px]">{p.dim}</span>
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <label className="font-ui text-muted-foreground text-[10px] uppercase tracking-wider">
              Width (m)
            </label>
            <Input
              value={props.widthStr}
              onChange={(e) => props.onWidthStrChange(e.target.value)}
              className={cn(
                "text-xs",
                props.widthError && "border-destructive"
              )}
            />
            {props.widthError && (
              <span className="font-body text-destructive text-[10px]">
                {props.widthError}
              </span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <label className="font-ui text-muted-foreground text-[10px] uppercase tracking-wider">
              Depth (m)
            </label>
            <Input
              value={props.depthStr}
              onChange={(e) => props.onDepthStrChange(e.target.value)}
              className={cn(
                "text-xs",
                props.depthError && "border-destructive"
              )}
            />
            {props.depthError && (
              <span className="font-body text-destructive text-[10px]">
                {props.depthError}
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Environment */}
      <section>
        <StudioSectionLabel>Environment</StudioSectionLabel>
        <SegmentedControl<EnvPreset>
          value={props.environment}
          onValueChange={props.onEnvironmentChange}
          options={ENV_PRESET_ORDER.map((e) => ({
            value: e,
            label: e.charAt(0).toUpperCase() + e.slice(1),
          }))}
          className="w-full flex-wrap"
        />
        <p className="font-body text-muted-foreground mt-1.5 text-[10px] italic">
          {ENV_HINTS[props.environment]}
        </p>
      </section>

      {/* Catalog picker */}
      <section>
        <CatalogPiecePicker
          placedIds={props.placedIds}
          onPick={props.onPickPiece}
          onCatalogLoaded={props.onCatalogLoaded}
        />
      </section>

      {/* AI solve */}
      <section>
        <Button
          type="button"
          variant="accent"
          onClick={props.onResolve}
          disabled={!props.canResolve || props.resolving}
          className="w-full"
        >
          {props.resolving ? (
            "Solving…"
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              Re-solve layout with AI
            </>
          )}
        </Button>
        {props.resolveReason && (
          <p className="font-body text-muted-foreground mt-1.5 text-[10px] italic">
            {props.resolveReason}
          </p>
        )}
        <p className="font-body text-muted-foreground mt-1 text-[10px] italic">
          Uses v2&apos;s rule engine: bed against wall, desk near window, etc.
        </p>
      </section>
    </div>
  );
}
