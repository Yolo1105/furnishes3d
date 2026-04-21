/**
 * StudioPage — the unified three-tab Studio workspace.
 *
 * Composition mirrors furnishes_prod's `ImageGenWorkspace` + `AccountShell`:
 *
 *   .eva-dashboard-root               — account theme scope
 *     bg-muted flex flex-col          — outer gray gutter
 *     ├── top navbar (thin)
 *     └── grid (p-2 px-4 gap-2)
 *           ├── LEFT 260px bg-card     — tab-specific controls
 *           ├── CENTER flex-1 bg-card  — canvas (inspect / room)
 *           └── RIGHT 256px bg-card    — shared workspace (pieces / refine / advanced)
 *
 * Three tabs: generate | arrange | room.
 * Tab state syncs with ?tab= query param.
 * Session state persists to localStorage.
 */

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Save } from "lucide-react";
import { cn } from "@/lib/utils/cn";

import {
  BracketedSectionLabel,
  Button,
  StudioBottomActionStrip,
  StudioTopChrome,
} from "@/components/studio-ui";

import type {
  CatalogPiece,
  StudioTab,
} from "@/lib/studio/studio-types";
import {
  STUDIO_TAB_ORDER,
  STUDIO_TAB_LABELS,
  ROOM_SHAPE_PRESETS,
} from "@/lib/studio/studio-types";
import {
  defaultSnapshot,
  loadSession,
  saveSession,
  type WorkspaceSnapshot,
} from "@/lib/studio/session-storage";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";

// Generate tab
import { useGeneratePiece } from "@/hooks/use-generate-piece";
import { GenerateLeftPanel } from "./generate/GenerateLeftPanel";
import { GenerateCenterPanel } from "./generate/GenerateCenterPanel";
import { PieceFilmstrip } from "./generate/PieceFilmstrip";

// Arrange tab
import { useArrangeRoom } from "@/hooks/use-arrange-room";
import { ArrangeLeftPanel } from "./arrange/ArrangeLeftPanel";
import { ArrangeRoomScene } from "./arrange/ArrangeRoomScene";

// Budget tab
import { useBudget } from "@/hooks/use-budget";
import { BudgetLeftPanel } from "./budget/BudgetLeftPanel";
import { BudgetBasketView } from "./budget/BudgetBasketView";

// Room tab
import { PromptInput as RoomPromptInput } from "./room/RoomPromptInput";
import { StreamingStatus as RoomStreamingStatus } from "./room/RoomStreamingStatus";
import { StyleSummary as RoomStyleSummary } from "./room/RoomStyleSummary";
import { SceneViewer } from "@/components/studio/scene/SceneViewer";

// Shared right panel
import { PieceList } from "./shared/PieceList";
import { EditPanel } from "./shared/EditPanel";
import { RefineChat } from "./shared/RefineChat";
import { AdvancedPanel } from "./shared/AdvancedPanel";
import { SaveDialog } from "./shared/SaveDialog";
import { SavedRoomsList } from "./shared/SavedRoomsList";
import { LayoutQualityPanel } from "./shared/LayoutQualityPanel";
import { ColorDriftPanel } from "./shared/ColorDriftPanel";
import { LineageDrawer } from "./shared/LineageDrawer";
import { LayoutHealthWarning } from "./shared/LayoutHealthWarning";
import { VariantGrid } from "./shared/VariantGrid";
import { CompareReport } from "./shared/CompareReport";
import { TransitionPanel } from "./shared/TransitionPanel";
import { BenchmarkPicker } from "./shared/BenchmarkPicker";
import { BackendStatusDot } from "./shared/BackendStatusDot";
import { WhatIfPanel } from "./shared/WhatIfPanel";
import { ImproveLadderPanel } from "./shared/ImproveLadderPanel";
import { ExplainPanel } from "./shared/ExplainPanel";
import { useVariants } from "@/hooks/use-variants";
import { useHistory } from "@/hooks/use-history";
import { UndoRedoBar } from "./shared/UndoRedoBar";

export function StudioPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = readTabParam(searchParams.get("tab"));

  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [saveOpen, setSaveOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Variants + auto-critic-lite state. Mounted in the Room tab so users
  // can explore alternate layouts without re-running the full pipeline.
  const variantsHook = useVariants();
  const [healthDismissed, setHealthDismissed] = useState(false);
  // Compare state — set when user clicks "Compare all" on variants
  const [compareReport, setCompareReport] = useState<Record<string, unknown> | null>(null);
  const [compareLoading, setCompareLoading] = useState(false);

  const sessionId = useDirectorSceneStore((s) => s.sessionId);
  const historyHook = useHistory({
    sessionId,
    replaceScene: (scene) => {
      useDirectorSceneStore.getState().replaceScene(scene);
    },
  });

  // Auto-save versions on meaningful scene changes. We fingerprint the
  // scene by piece count + position hash so we don't re-save on identical
  // state (e.g., when a selection ref changes but nothing else).
  const lastFingerprintRef = useRef<string>("");
  const roomSceneRaw = useDirectorSceneStore((s) => s.scene);
  useEffect(() => {
    if (!roomSceneRaw || !sessionId) return;
    const fp = `${roomSceneRaw.pieces.length}|${roomSceneRaw.pieces
      .map(
        (p) =>
          `${p.id}@${p.position.x.toFixed(2)},${p.position.y.toFixed(2)}r${
            p.rotation.z_angle
          }`
      )
      .sort()
      .join(";")}|${roomSceneRaw.layout_score ?? 0}`;
    if (fp === lastFingerprintRef.current) return;
    const isFirstSave = lastFingerprintRef.current === "";
    lastFingerprintRef.current = fp;
    // Skip the very first fingerprint — that's the initial scene load,
    // save_version was likely already fired by whoever set the scene.
    if (!isFirstSave) {
      historyHook.saveVersion(roomSceneRaw, "scene_edit");
    } else {
      // But do save the initial scene so there's a baseline to undo to
      historyHook.saveVersion(roomSceneRaw, "initial");
    }
  }, [roomSceneRaw, sessionId, historyHook]);

  // Shared Room Director store (scene, pieces, refine)
  const roomScene = useDirectorSceneStore((s) => s.scene);
  const roomPhase = useDirectorSceneStore((s) => s.phase);
  const selectedPieceId = useDirectorSceneStore((s) => s.selectedPieceId);
  const replaceScene = useDirectorSceneStore((s) => s.replaceScene);

  // Tab hooks
  const gen = useGeneratePiece();
  const arrange = useArrangeRoom();
  const budgetHook = useBudget();

  // Catalog cache (shared by Arrange + right panel on Generate)
  const [catalog, setCatalog] = useState<CatalogPiece[]>([]);

  // ================ HYDRATION from localStorage ================
  useEffect(() => {
    const snap = loadSession() ?? defaultSnapshot();
    // Honor ?tab= param if present, else hydrated tab
    setTab(initialTab);
    gen.hydrate({
      prompt: snap.generate.prompt,
      quality: snap.generate.quality,
      models: snap.generate.models,
      filmRows: snap.generate.filmRows,
      activeKey: snap.generate.activeKey,
    });
    arrange.hydrate({
      roomShapeId: snap.arrange.roomShapeId,
      widthStr: snap.arrange.widthStr,
      depthStr: snap.arrange.depthStr,
      environment: snap.arrange.environment,
      placedPieceIds: snap.arrange.placedPieceIds,
      selectedPieceId: snap.arrange.selectedPieceId,
    });
    if (snap.budget) {
      budgetHook.hydrate({
        budget: snap.budget.budget,
        style: snap.budget.style as Parameters<typeof budgetHook.hydrate>[0]["style"],
        requiredCats: snap.budget.requiredCats,
        solver: snap.budget.solver,
        iterations: snap.budget.iterations,
      });
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ================ PERSIST on change ================
  useEffect(() => {
    if (!hydrated) return;
    const snap: Omit<WorkspaceSnapshot, "savedAt"> = {
      version: 1,
      tab,
      generate: {
        prompt: gen.prompt,
        quality: gen.quality,
        models: Array.from(gen.models),
        filmRows: gen.filmRows,
        activeKey: gen.activeKey,
      },
      arrange: {
        roomShapeId: arrange.roomShapeId,
        widthStr: arrange.widthStr,
        depthStr: arrange.depthStr,
        environment: arrange.environment,
        placedPieceIds: arrange.placed.map((p) => p.pieceId),
        selectedPieceId: arrange.selectedPieceId,
      },
      budget: {
        budget: budgetHook.budget,
        style: budgetHook.style,
        requiredCats: budgetHook.requiredCats,
        solver: budgetHook.solver,
        iterations: budgetHook.iterations,
      },
      room: {
        prompt: "", // scene store already persists to disk on save; prompt is transient
      },
    };
    saveSession(snap);
  }, [
    hydrated,
    tab,
    gen.prompt,
    gen.quality,
    gen.models,
    gen.filmRows,
    gen.activeKey,
    arrange.roomShapeId,
    arrange.widthStr,
    arrange.depthStr,
    arrange.environment,
    arrange.placed,
    arrange.selectedPieceId,
    budgetHook.budget,
    budgetHook.style,
    budgetHook.requiredCats,
    budgetHook.solver,
    budgetHook.iterations,
  ]);

  // ================ Tab switch ================
  const switchTab = useCallback(
    (next: StudioTab) => {
      setTab(next);
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      router.replace(url.pathname + url.search);
    },
    [router]
  );

  // ================ Resume a saved room ================
  const resumeRoom = useCallback(
    async (roomId: string) => {
      try {
        const res = await fetch(`/api/rooms/${roomId}`);
        if (!res.ok) return;
        const record = await res.json();
        const loadedScene = {
          style: record.style,
          room: {
            width_m: record.widthM,
            depth_m: record.depthM,
            height_m: record.heightM,
            shape: record.roomShapeId,
            openings: [],
          },
          pieces: record.placements.map(
            (p: {
              pieceId: string;
              category: string;
              description: string;
              positionX: number;
              positionZ: number;
              positionY: number;
              rotationY: number;
              dimensionsM: { length: number; width: number; height: number };
              providerGlbUrl: string | null;
              previewGlbUrl: string | null;
            }) => ({
              id: p.pieceId,
              category: p.category,
              description: p.description,
              dimensions: p.dimensionsM,
              position: { x: p.positionX, y: p.positionZ, z: p.positionY },
              rotation: { z_angle: p.rotationY },
              is_on_floor: true,
              glb_url: p.providerGlbUrl,
              preview_glb_url: p.previewGlbUrl,
              generation_status: p.providerGlbUrl
                ? ("hero_ready" as const)
                : p.previewGlbUrl
                  ? ("preview_ready" as const)
                  : ("pending" as const),
            })
          ),
          reference_image_url: record.referenceImageUrl ?? null,
          layout_archetype: record.layoutArchetype ?? null,
        };
        replaceScene(loadedScene);
        switchTab("room");
      } catch {
        /* ignore */
      }
    },
    [replaceScene, switchTab]
  );

  // ================ Cross-tab actions ================

  /** Generate: send current prompt to Room tab as a seed. */
  const sendGenerateToRoom = useCallback(() => {
    // Pass the prompt as a URL param so the Room tab picks it up
    const p = gen.prompt.trim();
    if (!p) return;
    // Use the existing store's setPrompt via search param
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "room");
    url.searchParams.set("seedPrompt", p);
    router.replace(url.pathname + url.search);
    setTab("room");
  }, [gen.prompt, router]);

  /** Arrange: send current pieces to Arrange tab. */
  const sendFilmstripToArrange = useCallback(() => {
    // Add the completed film row's piece to arrange if not already there
    const completed = gen.filmRows.filter(
      (r) => r.status === "done" && r.pieceId
    );
    if (completed.length === 0) return;
    for (const r of completed) {
      if (!r.pieceId) continue;
      arrange.addPiece(r.pieceId);
    }
    switchTab("arrange");
  }, [gen.filmRows, arrange, switchTab]);

  /**
   * Budget → Arrange: for each basket item, create a placeholder CatalogPiece
   * (category-derived title, null GLB) via POST /api/pieces so the Arrange tab
   * can see + position them. The user later generates real 3D models in the
   * Generate tab by clicking the placeholder.
   */
  const sendBasketToArrange = useCallback(async () => {
    const basket = budgetHook.basket;
    if (!basket || basket.basket.length === 0) return;

    const createdIds: string[] = [];
    for (const item of basket.basket) {
      // Map catalog category back to a studio category
      const studioCat = CATALOG_TO_STUDIO[item.category] ?? item.category.replace(/s$/, "");
      const title = `${item.style} ${studioCat} (~$${item.price})`;
      const prompt = `${item.style.toLowerCase()} ${studioCat}, $${item.price} price range, studio product photography`;
      try {
        const res = await fetch("/api/pieces", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            prompt,
            quality: {
              tier: "balanced",
              imageQuality: "balanced",
              meshQuality: "balanced",
              meshModel: "hunyuan3d",
            },
            source: "generate",
            // No provider URLs — this is a placeholder until the user generates
            providerImageUrl: null,
            providerGlbUrl: null,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { id?: string };
          if (data.id) createdIds.push(data.id);
        }
      } catch {
        /* continue; we still switch tabs so the user can see what succeeded */
      }
    }

    // Place each created piece into Arrange (back-wall linear placement)
    for (const id of createdIds) {
      arrange.addPiece(id);
    }
    switchTab("arrange");
  }, [budgetHook.basket, arrange, switchTab]);

  // Right-panel visibility per tab
  const showRightPanel =
    (tab === "arrange" && arrange.placed.length > 0) ||
    (tab === "room" && !!roomScene) ||
    (tab === "generate" && gen.filmRows.length > 1);

  return (
    <div className="eva-dashboard-root bg-muted flex h-dvh min-h-0 w-full flex-col overflow-hidden">
      {/* ===== TOP NAVBAR ===== */}
      <header className="border-border bg-card flex h-[52px] shrink-0 items-center justify-between border-b px-4">
        <div className="flex items-baseline gap-3">
          <BracketedSectionLabel
            label="STUDIO"
            size="compact"
            labelClassName="font-ui tracking-wider"
          />
          <span className="font-body text-muted-foreground text-[11px]">
            generate · arrange · design
          </span>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center gap-0.5">
          {STUDIO_TAB_ORDER.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => switchTab(t)}
              className={cn(
                "font-ui relative px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider transition-colors",
                tab === t
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {STUDIO_TAB_LABELS[t]}
              {tab === t && (
                <span
                  aria-hidden
                  className="bg-accent absolute inset-x-3 bottom-0 h-0.5"
                />
              )}
            </button>
          ))}
        </div>

        {/* Right-side: backend status + undo/redo when scene exists */}
        {roomScene ? (
          <div className="flex items-center gap-3">
            <BackendStatusDot />
            <UndoRedoBar
              canUndo={historyHook.canUndo}
              canRedo={historyHook.canRedo}
              busy={historyHook.busy}
              history={historyHook.history}
              onUndo={historyHook.undo}
              onRedo={historyHook.redo}
              onJumpTo={historyHook.jumpTo}
            />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <BackendStatusDot />
            <span className="font-ui text-muted-foreground text-[10px] uppercase tracking-[0.12em]">
              Furnishes · Studio
            </span>
          </div>
        )}
      </header>

      {/* ===== PANEL FRAME ===== */}
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-2 overflow-hidden p-2 px-4">
        <div className="hidden h-full min-h-0 w-full gap-2 overflow-hidden md:flex md:flex-row">
          {/* LEFT */}
          <aside className="eva-studio border-border bg-card flex h-full w-64 shrink-0 flex-col overflow-hidden border">
            <div className="border-border flex h-[60px] shrink-0 items-center justify-between border-b px-4">
              <span className="font-ui text-foreground text-[13px] font-medium">
                {tab === "generate"
                  ? "Generate piece"
                  : tab === "arrange"
                    ? "Arrange room"
                    : "Design room"}
              </span>
              <span className="font-body text-muted-foreground text-[11px] capitalize">
                {tab === "generate"
                  ? gen.running
                    ? "running"
                    : "ready"
                  : tab === "arrange"
                    ? arrange.resolving
                      ? "solving"
                      : "ready"
                    : roomPhase === "idle"
                      ? "ready"
                      : roomPhase}
              </span>
            </div>

            <div className="account-main-scroll flex-1 overflow-y-auto px-4 py-4">
              {tab === "generate" && (
                <>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="font-ui text-muted-foreground text-[10px] uppercase tracking-wider">
                      Quick start
                    </span>
                    <BenchmarkPicker
                      onLoadBenchmark={(sceneGraph) => {
                        // Load a benchmark's SceneGraph directly into the Room
                        // tab. Fire /api/design-room/layout with the converted
                        // SG to seed the scene, then flip tabs.
                        (async () => {
                          try {
                            const res = await fetch("/api/director/design-room", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                scene_graph: sceneGraph,
                              }),
                            });
                            if (res.ok) {
                              const data = await res.json();
                              if (data?.scene) {
                                replaceScene(data.scene);
                                switchTab("room");
                              }
                            }
                          } catch {
                            // Silent; user can retry
                          }
                        })();
                      }}
                    />
                  </div>
                  <GenerateLeftPanel
                    prompt={gen.prompt}
                    onPromptChange={gen.setPrompt}
                    quality={gen.quality}
                    onQualityChange={gen.setQuality}
                    models={gen.models}
                    onToggleModel={gen.toggleModel}
                    running={gen.running}
                    hasCompletedRow={gen.filmRows.some((r) => r.status === "done")}
                    onRun={() => gen.runGeneration()}
                    errorMessage={gen.errorMessage}
                    onClearError={gen.clearError}
                  />
                </>
              )}

              {tab === "arrange" && (
                <ArrangeLeftPanel
                  roomShapeId={arrange.roomShapeId}
                  onApplyShapePreset={arrange.applyShapePreset}
                  widthStr={arrange.widthStr}
                  onWidthStrChange={arrange.setWidthStr}
                  depthStr={arrange.depthStr}
                  onDepthStrChange={arrange.setDepthStr}
                  widthError={arrange.widthError}
                  depthError={arrange.depthError}
                  environment={arrange.environment}
                  onEnvironmentChange={arrange.setEnvironment}
                  placedIds={
                    new Set(arrange.placed.map((p) => p.pieceId))
                  }
                  onPickPiece={(p) => {
                    const r = arrange.addPiece(p.id);
                    if (!r.ok && r.reason) alert(r.reason);
                  }}
                  onCatalogLoaded={setCatalog}
                  resolving={arrange.resolving}
                  onResolve={() => arrange.runResolve(catalog)}
                  canResolve={arrange.placed.length > 0 && !arrange.resolving}
                  resolveReason={arrange.resolveReason}
                />
              )}

              {tab === "budget" && (
                <BudgetLeftPanel budget={budgetHook} />
              )}

              {tab === "room" && (
                <>
                  <RoomPromptInput />
                  {roomPhase !== "idle" && (
                    <div className="border-border mt-5 border-t pt-4">
                      <RoomStreamingStatus />
                    </div>
                  )}
                  {roomScene && (
                    <div className="border-border mt-5 border-t pt-4">
                      <RoomStyleSummary />
                    </div>
                  )}
                  {roomPhase === "idle" && (
                    <div className="border-border mt-5 border-t pt-4">
                      <SavedRoomsList onResume={resumeRoom} />
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* CENTER */}
          <main className="eva-studio border-border bg-card flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border">
            <StudioTopChrome>
              <div className="min-w-0">
                <span className="font-ui text-foreground text-[13px] font-medium">
                  {tab === "generate"
                    ? "Inspect"
                    : tab === "arrange"
                      ? "Room preview"
                      : tab === "budget"
                        ? "Budget basket"
                        : roomScene
                          ? "Scene preview"
                          : "Awaiting prompt"}
                </span>
                <span className="font-body text-muted-foreground ml-2 text-[12px]">
                  {tab === "generate" && gen.filmRows.length > 0 && (
                    <>· {gen.filmRows.length} in session</>
                  )}
                  {tab === "arrange" && (
                    <>
                      · {arrange.widthM.toFixed(1)} × {arrange.depthM.toFixed(1)} m
                      · {arrange.placed.length} placed
                    </>
                  )}
                  {tab === "budget" && budgetHook.basket && (
                    <>
                      · ${budgetHook.basket.total.toLocaleString()} / $
                      {budgetHook.basket.budget.toLocaleString()} ·{" "}
                      {budgetHook.basket.basket.length} pieces
                    </>
                  )}
                  {tab === "room" && roomScene && (
                    <>
                      · {roomScene.room.width_m.toFixed(1)} ×{" "}
                      {roomScene.room.depth_m.toFixed(1)} m ·{" "}
                      {roomScene.pieces.length} pieces
                    </>
                  )}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {/* Cross-tab actions */}
                {tab === "generate" &&
                  gen.filmRows.some((r) => r.status === "done") && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={sendFilmstripToArrange}
                      className="font-ui rounded-none px-2 py-1.5 text-[10px] font-medium"
                    >
                      <Plus className="h-3 w-3" />
                      Send to Arrange
                    </Button>
                  )}
              </div>
            </StudioTopChrome>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {tab === "generate" && (
                <GenerateCenterPanel
                  filmRows={gen.filmRows}
                  activeKey={gen.activeKey}
                  running={gen.running}
                  streamHint={gen.streamHint}
                />
              )}
              {tab === "arrange" && (
                <ArrangeRoomScene
                  widthM={arrange.widthM}
                  depthM={arrange.depthM}
                  environment={arrange.environment}
                  catalog={catalog}
                  placements={arrange.placed}
                  selectedPieceId={arrange.selectedPieceId}
                  onSelectPiece={arrange.selectPiece}
                  onUpdatePosition={arrange.updatePiecePosition}
                />
              )}
              {tab === "budget" && (
                <BudgetBasketView
                  basket={budgetHook.basket}
                  loading={budgetHook.loading === "solve"}
                  onSendToArrange={
                    budgetHook.basket &&
                    budgetHook.basket.basket.length > 0
                      ? sendBasketToArrange
                      : undefined
                  }
                />
              )}
              {tab === "room" && <SceneViewer />}
            </div>

            {/* Bottom action strip */}
            <StudioBottomActionStrip>
              {tab === "generate" ? (
                <PieceFilmstrip
                  rows={gen.filmRows}
                  activeKey={gen.activeKey}
                  onSelect={gen.setActiveKey}
                  onRemove={gen.removeRow}
                />
              ) : (
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-ui text-[11px] font-medium">
                      Session
                    </span>
                    <span className="font-body text-muted-foreground ml-2 text-[11px]">
                      {tab === "arrange"
                        ? arrange.placed.length > 0
                          ? "Drag selected pieces to reposition"
                          : "Pick pieces from the left panel"
                        : roomScene
                          ? "Drag selected pieces to reposition"
                          : "—"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {((tab === "arrange" && arrange.placed.length > 0) ||
                      (tab === "room" && roomScene)) && (
                      <Button
                        type="button"
                        variant="accent"
                        size="sm"
                        onClick={() => setSaveOpen(true)}
                        className="font-ui rounded-none px-3 text-[11px]"
                      >
                        <Save className="h-3 w-3" />
                        Save room
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </StudioBottomActionStrip>
          </main>

          {/* RIGHT — shared workspace (only when a scene exists) */}
          {showRightPanel && (
            <aside className="border-border bg-card flex h-full w-64 shrink-0 flex-col overflow-hidden border">
              <div className="border-border flex h-[60px] shrink-0 items-center justify-between border-b px-3">
                <span className="font-ui text-foreground text-[13px] font-medium">
                  Workspace
                </span>
                <span className="font-body text-muted-foreground text-[11px]">
                  {tab === "arrange"
                    ? `${arrange.placed.length} placed`
                    : selectedPieceId
                      ? "1 selected"
                      : "nothing selected"}
                </span>
              </div>

              <div className="account-main-scroll flex-1 overflow-y-auto">
                {tab === "room" && (
                  <>
                    {/* Auto-critic lite: passive quality nudge when score < 60.
                        CTA opens the variants grid below. */}
                    <LayoutHealthWarning
                      scene={roomScene}
                      dismissed={healthDismissed}
                      onDismiss={() => setHealthDismissed(true)}
                      onShowVariants={() => {
                        if (roomScene) {
                          // Build a minimal SceneGraph from the current scene
                          // (variants only need pieces + room + style).
                          variantsHook.generate(
                            {
                              style: roomScene.style,
                              room: roomScene.room,
                              pieces: roomScene.pieces.map((p) => ({
                                id: p.id,
                                category: p.category,
                                description: p.description,
                                user_requested: true,
                                dimensions_hint: p.dimensions,
                              })),
                              relations: [],
                            } as unknown as Parameters<typeof variantsHook.generate>[0],
                            3
                          );
                        }
                      }}
                    />
                    {/* Variants grid — hidden until user clicks "Show variants" */}
                    <VariantGrid
                      variants={variantsHook.variants}
                      loading={variantsHook.loading}
                      error={variantsHook.error}
                      warnings={variantsHook.warnings}
                      onPickVariant={(v) => {
                        // Replace the current scene with the chosen variant's
                        // arrangement. Pieces keep their IDs so GLB URLs and
                        // generation_status carry over from the parent scene —
                        // only positions/rotations change.
                        if (!roomScene) return;
                        const variantScene = v.scene as typeof roomScene;
                        const byId = new Map(
                          variantScene.pieces.map((p) => [p.id, p])
                        );
                        const merged = {
                          ...roomScene,
                          layout_score: variantScene.layout_score ?? null,
                          score_breakdown:
                            variantScene.score_breakdown ?? null,
                          pieces: roomScene.pieces.map((p) => {
                            const variantPiece = byId.get(p.id);
                            if (!variantPiece) return p;
                            return {
                              ...p,
                              position: variantPiece.position,
                              rotation: variantPiece.rotation,
                              // dims stay the same (furniture didn't swap)
                            };
                          }),
                        };
                        useDirectorSceneStore.getState().replaceScene(merged);
                        variantsHook.clear();
                        setHealthDismissed(true);
                      }}
                      onRegenerate={() => {
                        if (roomScene) {
                          variantsHook.generate(
                            {
                              style: roomScene.style,
                              room: roomScene.room,
                              pieces: roomScene.pieces.map((p) => ({
                                id: p.id,
                                category: p.category,
                                description: p.description,
                                user_requested: true,
                                dimensions_hint: p.dimensions,
                              })),
                              relations: [],
                            } as unknown as Parameters<typeof variantsHook.generate>[0],
                            3
                          );
                        }
                      }}
                      onDismiss={() => variantsHook.clear()}
                      onCompareAll={async () => {
                        // Fire /api/compare with all current variant scenes
                        if (variantsHook.variants.length < 2) return;
                        setCompareLoading(true);
                        setCompareReport(null);
                        try {
                          const res = await fetch("/api/director/compare", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              scenes: variantsHook.variants.map((v) => v.scene),
                              names: variantsHook.variants.map(
                                (_, i) => `Variant ${i + 1}`
                              ),
                            }),
                          });
                          const data = (await res.json()) as {
                            available?: boolean;
                            report?: Record<string, unknown>;
                            error?: string;
                          };
                          if (data.available && data.report) {
                            setCompareReport(data.report);
                          }
                        } catch {
                          // Silently swallow — user can retry
                        } finally {
                          setCompareLoading(false);
                        }
                      }}
                      onMix={async (variantA, variantB, keepFromA) => {
                        // Fire /api/mix and replace the live scene with the
                        // resulting hybrid. Auto-save as a version.
                        setCompareLoading(true);
                        try {
                          const res = await fetch("/api/director/mix", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              scene_a: variantA.scene,
                              scene_b: variantB.scene,
                              keep_from_a: keepFromA,
                            }),
                          });
                          const data = (await res.json()) as {
                            available?: boolean;
                            mixed_scene?: typeof roomScene;
                            error?: string;
                          };
                          if (data.available && data.mixed_scene) {
                            useDirectorSceneStore
                              .getState()
                              .replaceScene(data.mixed_scene);
                            historyHook.saveVersion(
                              useDirectorSceneStore.getState().scene!,
                              "variants_mixed",
                              "Mixed variants A + B"
                            );
                            variantsHook.clear();
                          }
                        } catch {
                          // User can retry
                        } finally {
                          setCompareLoading(false);
                        }
                      }}
                    />
                    {compareLoading && (
                      <div className="border-border bg-muted/20 flex items-center gap-2 border-b px-3 py-2">
                        <span className="font-body text-muted-foreground text-[11px]">
                          Comparing variants…
                        </span>
                      </div>
                    )}
                    {compareReport && (
                      <CompareReport
                        report={compareReport}
                        onDismiss={() => setCompareReport(null)}
                      />
                    )}
                    {/* Transition panel — convert room purpose */}
                    {roomScene && <TransitionPanel scene={roomScene} />}
                    {/* What-if preview: hypothetical add/remove/replace */}
                    {roomScene && (
                      <WhatIfPanel
                        scene={roomScene}
                        onApplyRemove={(pieceId) => {
                          useDirectorSceneStore.getState().removePiece(pieceId);
                          historyHook.saveVersion(
                            useDirectorSceneStore.getState().scene!,
                            "what_if_remove",
                            `Removed ${pieceId}`
                          );
                        }}
                        onApplyAdd={(category, dims) => {
                          // Add a placeholder piece to the scene. User will
                          // need to regenerate assets from the pipeline to
                          // get real GLBs for it.
                          const scene = useDirectorSceneStore.getState().scene;
                          if (!scene) return;
                          const newId = `${category}_${Date.now().toString(36)}`;
                          const newPiece = {
                            id: newId,
                            category,
                            description: category,
                            dimensions: dims,
                            position: {
                              x: scene.room.width_m / 2,
                              y: scene.room.depth_m / 2,
                              z: dims.height / 2,
                            },
                            rotation: { z_angle: 0 },
                            is_on_floor: true,
                            glb_url: null,
                            preview_glb_url: null,
                            generation_status: "pending" as const,
                          };
                          useDirectorSceneStore.getState().replaceScene({
                            ...scene,
                            pieces: [...scene.pieces, newPiece],
                          });
                          historyHook.saveVersion(
                            useDirectorSceneStore.getState().scene!,
                            "what_if_add",
                            `Added ${category}`
                          );
                        }}
                        onApplyReplace={(pieceId, category, dims) => {
                          const scene = useDirectorSceneStore.getState().scene;
                          if (!scene) return;
                          useDirectorSceneStore.getState().replaceScene({
                            ...scene,
                            pieces: scene.pieces.map((p) =>
                              p.id === pieceId
                                ? {
                                    ...p,
                                    category,
                                    description: category,
                                    dimensions: dims,
                                    glb_url: null,
                                    preview_glb_url: null,
                                    generation_status: "pending" as const,
                                  }
                                : p
                            ),
                          });
                          historyHook.saveVersion(
                            useDirectorSceneStore.getState().scene!,
                            "what_if_replace",
                            `Replaced ${pieceId} with ${category}`
                          );
                        }}
                      />
                    )}
                    <PieceList />
                    {selectedPieceId && <EditPanel />}
                    <RefineChat />
                    <AdvancedPanel />
                    {roomScene && <LayoutQualityPanel scene={roomScene} />}
                    {roomScene && <ImproveLadderPanel scene={roomScene} />}
                    {roomScene && <ExplainPanel scene={roomScene} />}
                    {roomScene && roomScene.pieces.length > 0 && (
                      <ColorDriftPanel
                        sampledColors={roomScene.pieces.map((p) => ({
                          piece_id: p.id,
                          // Real mesh-sampled color from PlacedPieceMesh's
                          // area-weighted material traversal. Falls back to
                          // a neutral gray if the piece hasn't rendered yet.
                          dominant_hex:
                            useDirectorSceneStore.getState().sampledColors[p.id] ??
                            "#9a8878",
                        }))}
                        palette={{
                          walls: roomScene.style.palette.walls,
                          accent: roomScene.style.palette.accent,
                          floor_tint:
                            roomScene.style.palette.floor_tint ?? "#a08060",
                        }}
                        onApplyTints={(tints) => {
                          useDirectorSceneStore.getState().applyColorTints(
                            tints.map((t) => ({
                              piece_id: t.piece_id,
                              tint_rgb: t.tint_rgb,
                            }))
                          );
                        }}
                      />
                    )}
                  </>
                )}
                {tab === "arrange" && (
                  <ArrangeRightPanel
                    placements={arrange.placed}
                    catalog={catalog}
                    selectedPieceId={arrange.selectedPieceId}
                    onSelectPiece={arrange.selectPiece}
                    onRemovePiece={arrange.removePiece}
                  />
                )}
                {tab === "generate" && gen.activeKey && (
                  <LineageDrawer
                    items={gen.filmRows.map((r) => ({
                      id: r.pieceId ?? r.key,
                      title:
                        r.status === "done"
                          ? `Piece ${String(r.badge).padStart(2, "0")}`
                          : `Piece ${String(r.badge).padStart(2, "0")} (${r.status})`,
                      sourceId: r.sourcePieceId ?? null,
                    }))}
                    selectedId={
                      gen.filmRows.find((r) => r.key === gen.activeKey)
                        ?.pieceId ?? gen.activeKey
                    }
                    onSelect={(id) => {
                      // Find matching filmRow and activate it
                      const row = gen.filmRows.find(
                        (r) => r.pieceId === id || r.key === id
                      );
                      if (row) gen.setActiveKey(row.key);
                    }}
                  />
                )}
              </div>
            </aside>
          )}
        </div>
      </div>

      <SaveDialog open={saveOpen} onClose={() => setSaveOpen(false)} />
    </div>
  );
}

// ======================================================================
// Helpers
// ======================================================================

function readTabParam(raw: string | null): StudioTab {
  if (raw === "generate" || raw === "arrange" || raw === "room") return raw;
  // Default to Room tab — the main product experience (full text-to-3D-room
  // pipeline). Generate/Arrange/Budget are power-user paths for finer control.
  return "room";
}

// Simple piece list for the Arrange tab's right panel.
// (The Room tab uses the existing richer PieceList from /shared.)
function ArrangeRightPanel({
  placements,
  catalog,
  selectedPieceId,
  onSelectPiece,
  onRemovePiece,
}: {
  placements: ReturnType<typeof useArrangeRoom>["placed"];
  catalog: CatalogPiece[];
  selectedPieceId: string | null;
  onSelectPiece: (id: string | null) => void;
  onRemovePiece: (id: string) => void;
}) {
  if (placements.length === 0) {
    return (
      <div className="px-3 py-3">
        <p className="font-body text-muted-foreground text-[11px] italic">
          Add pieces from the left panel to see them here.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-col">
      <div className="px-3 pt-3 pb-2">
        <span className="font-ui text-muted-foreground text-[10px] uppercase tracking-[0.12em]">
          Placed ({placements.length})
        </span>
      </div>
      <ul className="flex-1 overflow-y-auto px-1 pb-2">
        {placements.map((p) => {
          const piece = catalog.find((c) => c.id === p.pieceId);
          const selected = selectedPieceId === p.pieceId;
          return (
            <li
              key={p.pieceId}
              className={cn(
                "group relative flex cursor-pointer items-center gap-2 px-2 py-1.5 transition-colors",
                selected
                  ? "bg-[var(--fur-accent-light)]"
                  : "hover:bg-muted/60"
              )}
              onClick={() => onSelectPiece(selected ? null : p.pieceId)}
            >
              <span
                aria-hidden
                className={cn(
                  "h-8 w-0.5 shrink-0 transition-colors",
                  selected ? "bg-accent" : "bg-transparent"
                )}
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="font-ui text-foreground truncate text-xs font-medium">
                  {piece?.title ?? p.pieceId}
                </span>
                <span className="font-body text-muted-foreground font-mono text-[10px]">
                  ({p.x.toFixed(1)}, {p.z.toFixed(1)}) ·{" "}
                  {((p.rotationY * 180) / Math.PI).toFixed(0)}°
                </span>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRemovePiece(p.pieceId);
                }}
                aria-label="Remove"
                className="font-body text-muted-foreground hover:text-destructive shrink-0 p-1 opacity-0 transition-opacity group-hover:opacity-100"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Mapping from the budget catalog's 6 categories back to a studio
// category token. Used when translating basket items into placeholder
// catalog entries.
const CATALOG_TO_STUDIO: Record<string, string> = {
  beds: "bed",
  chairs: "chair",
  sofas: "sofa",
  tables: "table",
  lamps: "floor_lamp",
  dressers: "wardrobe",
};
