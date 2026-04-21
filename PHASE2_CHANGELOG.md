# Phase 2 Changelog

Summary of changes from Phase 1 (`super-studio.zip`) to Phase 2 (`super-studio-phase2.zip`).

## Routes
- **Added:** `/studio` — full Room Director workspace with 3 tabs (Generate/Arrange/Room)
- **Unchanged:** `/`, `/generate`, `/planner`, `/budget`

TopNav went from 4 to 5 tabs. Keyboard shortcuts: `1-5` (was `1-4`). Order: Viewer, Generate, Studio, Planner, Budget.

## Source additions (~14,600 LOC)

All Room Director frontend source copied in with systematic namespace rewrites.

| New location | Content |
|---|---|
| `src/components/studio/*` | ~35 Studio components (generate/arrange/room/budget/shared + scene/) |
| `src/components/studio-ui/*` | Studio UI kit (button, card, input, textarea, segmented-control, 6 layout components) |
| `src/hooks/*` | 8 hooks (use-advanced, use-arrange-room, use-budget, use-design-stream, use-generate-piece, use-history, use-variants, use-what-if) |
| `src/lib/studio/*` | 5 files (arrange-math, generate-pipeline, pieces-catalog, session-storage, studio-types) |
| `src/lib/pipeline/*` | 4 pipeline files |
| `src/lib/providers/*` | 3 provider files |
| `src/lib/queue/*` | Job queue |
| `src/lib/ratelimit/*` | Rate limiter |
| `src/lib/cache/*` | Cache |
| `src/lib/color/*` | Color utilities |
| `src/lib/budget/*` | Budget types |
| `src/lib/director/rd-native-schema.ts` | RD's plain-TS schema (separate from Phase 1's Zod) |
| `src/lib/director/rd-api-client.ts` | RD's API client |
| `src/lib/store/director-scene-store.ts` | RD's scene store (renamed) |

Missing utility files (`friendly-error`, `sse`, `procedural-textures`) also copied.

## New API proxies (6)

| Route | Source | Notes |
|---|---|---|
| `/api/advanced/[...path]` | RD | Allow-listed multiplexer with rate limiting |
| `/api/arrange/resolve` | RD | Layout solver with linear-back-wall fallback if Python is down |
| `/api/generate-asset` | RD | Piece generation routing |
| `/api/jobs/[id]` | RD | Async job status polling |
| `/api/pieces + /api/pieces/[id]` | RD | Catalog piece CRUD using `lib/studio/pieces-catalog.ts` |
| `/api/rooms + /api/rooms/[id]` | RD | Local file-based save/load (data/rooms/*.json) |

All original Phase 1 proxies still present and unchanged.

## Scene bridge

New module: `src/lib/bridge/sceneBridge.ts`
- `openInStudio()` — main store → director store (one-shot, via adapter)
- `saveBackToViewer()` — director store → main store (one-shot, via adapter, sets `sceneSource: "room-director"`)

New UI: `BridgeButton` subcomponent in TopNav, context-aware:
- On `/studio` → "← Save to viewer"
- On `/budget` → hidden
- Everywhere else → "Open in Studio →"

## Tests

Phase 1 ended at 51 frontend + 77 backend = 128 tests.
Phase 2 adds 21 frontend tests (0 backend changes): 72 + 77 = **149 tests**.

New test files:
- `tests/studio-route.test.ts` (4 tests)
- `tests/scene-bridge.test.ts` (6 tests)
- `tests/studio-panels.test.tsx` (8 tests)
- `tests/studio-tabs.test.tsx` (3 tests)

## Import rewrite rules applied (81 files touched)

| Before | After |
|---|---|
| `@/components/ui/*` | `@/components/studio-ui/*` |
| `@/components/scene/*` | `@/components/studio/scene/*` |
| `@/lib/director/schema` | `@/lib/director/rd-native-schema` |
| `@/lib/director/api-client` | `@/lib/director/rd-api-client` |
| `@/lib/store/scene-store` | `@/lib/store/director-scene-store` |
| `useSceneStore` | `useDirectorSceneStore` |

## Documentation

New files:
- `UTILIZATION_AUDIT.md` — feature coverage table showing 94% overall
- `PHASE2_CHANGELOG.md` — this file

Updated files:
- `README.md` — added Studio route, bridge buttons, two visual languages explanation
- `UNIFIED_ARCHITECTURE.md` — added Phase 2 section (Studio, two-store diagram, namespace map)
- `INTEGRATION_PROGRESS.md` — turns 9-12 added

## Known limitations (addressed in Phase 2.5)

| Gap | Impact | Fix turn |
|---|---|---|
| SavedRoomsList uses localStorage, not IDB — Studio-saved rooms don't appear in main project list | User sees two disconnected project histories | Turn 13 |
| Generated pieces render as colored boxes instead of real GLB meshes | Visual fidelity | Turn 13 |
| VariantGrid component exists but isn't mounted in any UI | Variant generation feature invisible | Turn 13 |

Projected utilization after Phase 2.5: **98%**.
