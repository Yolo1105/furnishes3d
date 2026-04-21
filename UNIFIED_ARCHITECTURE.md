# Super Studio — Architecture

## Top-level structure

```
super-studio/
├── src/                                Next.js 14 + React 18 + TypeScript
│   ├── app/                            App Router
│   │   ├── layout.tsx                  Global TopNav + Shortcuts + Toaster
│   │   ├── page.tsx                    / — InteriorViewer
│   │   ├── generate/page.tsx           /generate — PromptComposer + GeneratePreview
│   │   ├── planner/page.tsx            /planner — PlannerShell (8 tabs)
│   │   ├── budget/page.tsx             /budget — BudgetShell
│   │   └── api/
│   │       ├── chat/                   interior-studio's AI edit chat
│   │       ├── plan/                   Planner's multi-candidate arrangement
│   │       └── director/               21 proxies to Python backend
│   ├── components/
│   │   ├── viewer/                     The 3D scene + sidebars
│   │   │   ├── Apartment.tsx           GLB-based rendering (sceneSource="viewer")
│   │   │   ├── GeneratedApartment.tsx  Synthetic walls (sceneSource="room-director")
│   │   │   ├── Scene.tsx               Branches on sceneSource
│   │   │   ├── FurnitureMeshes.tsx     Hit cubes + visible meshes for generated
│   │   │   ├── HealthPanel.tsx         Compact live validation in right sidebar
│   │   │   └── RightSidebar.tsx        Details + Health panel
│   │   ├── generate/                   Prompt composer + preview
│   │   ├── planner/                    8 tab shell (ported verbatim)
│   │   ├── budget/                     BudgetShell (three-column layout)
│   │   └── shared/
│   │       ├── TopNav.tsx              4-tab fixed navigation
│   │       └── GlobalShortcuts.tsx     ⌘S save
│   └── lib/
│       ├── store/                      Zustand slices for interior-studio
│       │   ├── use-store.ts            Main store composition
│       │   ├── ui-flags-slice.ts       Includes sceneSource
│       │   ├── generation-slice.ts     Track status/prompt/variants
│       │   ├── planner-store.ts        SEPARATE store for planner UI
│       │   └── (furniture, walls, openings, history, ...)
│       ├── director/
│       │   ├── adapter.ts              RD ↔ interior-studio type bridge
│       │   ├── client.ts               Typed fetch wrappers
│       │   ├── schema.ts               Zod schemas mirroring Python
│       │   ├── streaming.ts            SSE consumer
│       │   └── useDesignStream.ts      Hook that writes SSE events to store
│       ├── projects/
│       │   ├── projectStore.ts         Schema 3.1.0 + IDB save/load
│       │   ├── projectLifecycle.ts     saveAsNew, resetToOriginal, load
│       │   └── useAutoSave.ts          Debounced write on store changes
│       ├── ai-planner/                 Planner's prompt + schema (verbatim)
│       ├── health/                     Validator + fixes + issue types (verbatim)
│       ├── scoring/                    Scoring rollup (verbatim)
│       └── api/proxy.ts                Shared proxyToPython helper
├── room-director-api/                  Python FastAPI (277 files, unchanged)
│   ├── app/                            Backend code
│   │   ├── main.py                     FastAPI entry
│   │   ├── models/schemas.py           Extended with WallSegment + AbsoluteOpening
│   │   ├── routes/                     ~20 endpoint groups
│   │   └── services/                   Solver, catalog bridge, LLM bridge
│   └── tests/                          77 pytest tests
└── tests/                              Frontend vitest (46 tests)
```

---

## Data flow: the three modes

### 1. Viewer-native editing (`sceneSource: "viewer"`)

```
Apartment.glb → extraction → FurnitureItem[] → useStore
                                    ↓
                           <FurnitureMeshes> (hit cubes over GLB geometry)
                                    ↓
                          <Apartment> renders the GLB meshes themselves
```

User drags a piece → `updateFurniture({x, z})` → store updates → mesh position follows.

### 2. Generated scenes (`sceneSource: "room-director"`)

```
Prompt → /api/director/design-room (SSE)
             ↓
         startDesignStream yields events
             ↓
         useDesignStream hook consumes events
             ↓
         assembledSceneToStudio() (adapter)
             ↓
         setFurniture + setRoomMeta + setSceneSource("room-director")
             ↓
         <Scene> mounts <GeneratedApartment> (synthetic walls)
         <FurnitureMeshes> renders colored boxes (isGenerated branch)
```

When a piece's `glb_url` arrives in a `piece_ready` event, the hook mutates just that piece's `meta.glbUrl`, replacing the colored box with the real mesh (TODO: real mesh loading is stubbed — colored boxes are acceptable placeholder).

### 3. Project loaded from IDB

```
loadProjectIntoStore(id) → loadProject(id) from IDB
                               ↓
                         migrateProject (3.0 → 3.1 if needed)
                               ↓
          StoredFurniture[] → FurnitureItem[] reconstruction
                               ↓
         setSceneSource(project.sceneSource)
                               ↓
         <Scene> picks the right apartment path
```

---

## The adapter — the linchpin

`src/lib/director/adapter.ts` is the **single place** where two type systems meet.

**Room Director (Python):**
- Position: `(x, y=depth, z=UP)`
- Dimensions: `{length, width, height}` where length=x-axis, width=y-axis, height=z-axis
- Rotation: `{z_angle: degrees}`
- Room: `{width_m, depth_m, height_m}`

**interior-studio (TypeScript):**
- Position: `(x, y=UP, z=depth)`
- FurnitureItem: `{width, depth, height}` where width=X, depth=Z, height=Y
- Rotation: `0 | 90 | 180 | 270` (snapped)
- RoomMeta: `{minX, maxX, minZ, maxZ, minY, maxY, width, depth, height}`

**Axis swap in pieceToFurniture:**
```
RD.position.x → studio.x      (east-west, same)
RD.position.z → studio.y      (UP axis)
RD.position.y → studio.z      (depth)
RD.dimensions.length → studio.width   (x-extent)
RD.dimensions.width  → studio.depth   (z-extent)
RD.dimensions.height → studio.height  (vertical)
RD.rotation.z_angle (deg) → studio.rotation (snapped 0/90/180/270)
```

The exact rotation value is preserved in `meta.exactRotation` so round-tripping back to RD doesn't lose info.

**Round-trip tested:** 26 tests in `tests/adapter.test.ts` verify every field converts correctly both ways.

---

## The two Zustand stores

**Why two?** The Planner was originally built to integrate with interior-studio without touching the existing store. We preserved that boundary.

**`useStore`** (main) — `src/lib/store/use-store.ts`
- Furniture / Openings / Walls (user-drawn)
- Selection / History (undo-redo)
- UI flags (camera mode, grid snap, wall snap, `sceneSource`)
- Generation status (active prompt, stage)
- Projects (current project ID, name)

**`usePlannerStore`** (planner-specific) — `src/lib/store/planner-store.ts`
- Requirements (walkway min cm, door clearance, window access, bed against wall)
- Arrangements state (multi-candidate generation)
- Planner UI flags (show dimensions, show clearance, show walkability)

**Rule:** the main store has no reference to the planner store, and vice-versa. The HealthPanel reads from both but never bridges them — each slice stays in its home.

---

## Styling

- **Base aesthetic:** interior-studio's cream palette
  - `#FDF8F3` background, `#5C4A3A` text, `#C4915A` accent, `#E8DDD0` borders
- **Room Director tokens** (`fur-*` in `tailwind.config.js`) are mapped to the cream palette in `globals.css` — so when Phase 2 restores `/studio`, its components render in the cream style by default
- **Phase 2 escape hatch:** `.director-studio-scope` CSS class overrides the cream palette back to RD's original muted tones for the full Studio route
- No dark mode; designed for well-lit creative work sessions

---

## Testing pyramid

**Unit (fast, no I/O):** 46 frontend tests via vitest
- 4 proxy smoke tests (mocked fetch)
- 26 adapter round-trip tests (synthetic scenes)
- 4 generation slice tests (store state transitions)
- 3 health panel render tests
- 4 persistence migration tests
- 5 TopNav tests

**Backend (Python):** 77 tests via pytest
- 70 pre-existing Room Director API tests
- 7 new walls/openings derivation tests

**End-to-end (not yet automated):** the full user journey at the bottom of the README. Would benefit from Playwright in a future turn.

---

## Known limitations — honest inventory

1. **Generated pieces show as colored boxes, not real meshes.** The `glb_url` flows into `meta` correctly but `FurnitureMeshes` doesn't yet use `useGLTF(glbUrl)` for them. Fix is ~20 lines in FurnitureMeshes.
2. **Door / window openings are overlay markers, not CSG cutouts.** Walkability logic reads them correctly but visually they're thin colored rectangles rather than holes in walls.
3. **Variants (multiple layouts of one scene graph) aren't surfaced in UI.** The `/api/director/variants` proxy works but no page consumes it yet.
4. **SSE error recovery is minimal.** If the backend drops mid-stream, the user sees "error" status but can't resume.
5. **No end-to-end test.** The happy path has been traced manually but not automated. Adding Playwright is a natural Phase 2 task.
6. **One pre-existing flaky pytest** (`test_different_seeds_produce_different_layouts`). Passes on rerun. Not caused by this work.

---

## The five Q&A decisions, recap

Q1 — **Apartment model:** extended the interior-studio Apartment to support both modes (A). Scene.tsx branches on `sceneSource`.

Q2 — **Backend AssembledScene:** extended Python backend to include absolute-coord `walls` and `openings` (C). Option B would have done it client-side, but putting it in Python means the Planner gets real door positions to validate against regardless of whether the scene was generated or drawn by hand.

Q3 — **Styling:** unified cream base + `.director-studio-scope` override (A). Preserves visual continuity while leaving an escape hatch for Phase 2.

Q5 — **Generated scene provenance:** `originalScene` snapshot frozen on first save (and preserved across autosaves via merge). Enables "reset to original" without losing generation context.

Q7 — **Planner store:** separate Zustand instance that coexists (not a slice of the main store). Explicit bridging rules: cross-store reads are fine (HealthPanel reads both), cross-store imports are forbidden.

---

# Phase 2 additions

## The Studio route

`/studio` restores Room Director's original three-tab workspace (Generate/Arrange/Room) as a peer route alongside the unified viewer. It lives under a CSS scope class (`.director-studio-scope`) that flips CSS vars back to RD's original design tokens, so Studio looks like "real Studio" even though the rest of the app uses the cream aesthetic.

The Studio has its own scene store (`useDirectorSceneStore`), its own UI kit (`components/studio-ui/*`), its own hooks (`src/hooks/*`), and its own support libraries (`lib/pipeline`, `lib/providers`, `lib/queue`, `lib/ratelimit`, `lib/cache`, `lib/color`, `lib/budget`). These are deliberately isolated from the main app's counterparts so we never have to reconcile two mental models inside one file.

## Two scene stores

```
┌─────────────────────┐          ┌─────────────────────────┐
│  useStore (main)    │          │  useDirectorSceneStore  │
│                     │          │                         │
│  - furniture[]      │          │  - phase                │
│  - openings[]       │          │  - scene (AssembledScene)│
│  - userWalls[]      │          │  - pieces (Map)         │
│  - roomMeta         │          │  - selectedPieceId      │
│  - sceneSource      │          │  - events[]             │
│  - currentProjectId │          │                         │
│  - ...              │          │                         │
└──────────┬──────────┘          └───────────┬─────────────┘
           │                                  │
           │      sceneBridge.ts              │
           │                                  │
           │   openInStudio() ──────►         │
           │                                  │
           │   ◄────── saveBackToViewer()     │
           │                                  │
           └──────────────────────────────────┘
```

Rules:
- The stores **never auto-sync**. Every bridge call is a one-shot snapshot copy triggered by an explicit user button click.
- `openInStudio()` reads main store, builds a Zod `AssembledScene` via `studioToAssembledScene()`, casts to RD-native shape, writes to director store via `replaceScene()`.
- `saveBackToViewer()` reads director store's scene, converts via `assembledSceneToStudio()`, writes to main store. Sets `sceneSource: "room-director"` + pushes undo snapshot.
- Cast between Zod-typed and RD-native-typed `AssembledScene` uses `as unknown as` — runtime shape is identical (same backend), TypeScript nominal types differ. Safety comes from the adapter's 26 round-trip tests in Phase 1.

## Namespace map

Everything RD-sourced was renamed on the way in to avoid collision with existing Phase 1 code:

| Original location | New location | Why |
|---|---|---|
| `components/ui/*` | `components/studio-ui/*` | Planner's shadcn components live at `components/ui/*` |
| `components/scene/*` | `components/studio/scene/*` | Viewer has its own Scene.tsx |
| `lib/director/schema.ts` | `lib/director/rd-native-schema.ts` | Phase 1 schema is Zod-validated; RD's is plain TS |
| `lib/director/api-client.ts` | `lib/director/rd-api-client.ts` | Phase 1 has its own typed client |
| `lib/store/scene-store.ts` | `lib/store/director-scene-store.ts` | Avoids name collision with main useStore |
| `useSceneStore` hook | `useDirectorSceneStore` | Hook-name clarity |

Support libraries (`lib/pipeline`, `lib/providers`, etc.) were copied as-is because they had no Phase 1 equivalents.

## Phase 2 test coverage

21 new tests on top of Phase 1's 51:
- 4 studio-route smoke tests (file structure)
- 6 scene-bridge round-trip tests (including full fidelity check)
- 8 panel isolation mount tests
- 3 Room-tab component mount tests

Total Phase 2 end state: **72 frontend tests, 77 backend tests, TypeScript clean**.
