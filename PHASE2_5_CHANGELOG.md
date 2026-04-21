# Phase 2.5 Changelog

Summary of changes from Phase 2 (`super-studio-phase2.zip`) to Phase 2.5 final (`super-studio-final.zip`).

Phase 2.5 closed the three known partials in Phase 2's utilization audit plus added polish.

## Project-list unification (Turn 13)

**Before:** Studio's `SavedRoomsList` read from `/api/rooms` (file-based JSON under `data/rooms/`). Viewer/Generate saved to IDB via `projectStore.ts`. Two disconnected project histories.

**After:** `SavedRoomsList` rewritten to read from IDB via `listProjects()` filtered by `sceneSource === "room-director"`. Single unified project list.

Files changed:
- `src/components/studio/shared/SavedRoomsList.tsx` — rewritten (~50 LOC); localStorage path removed

## Real GLB rendering (Turn 13)

**Before:** Generated pieces (`meta.source === "room-director"`) always rendered as colored boxes sized to piece dimensions.

**After:** New component `GeneratedPieceMesh.tsx`:
- Uses `useGLTF(meta.glbUrl)` with Suspense
- Auto-centers + scales GLB to match piece dimensions
- Error boundary falls back to colored box on 404/CORS/malformed GLB
- `FurnitureMeshes` branches three ways: generated+GLB → real mesh; generated+no-GLB → colored box; viewer-native → invisible hit cube

Files changed:
- `src/components/viewer/GeneratedPieceMesh.tsx` — new, ~90 LOC
- `src/components/viewer/FurnitureMeshes.tsx` — extended HitCube rendering branch

## Variants UI surfaced (Turn 13)

**Before:** `VariantGrid` component existed but its hook posted to `/api/variants` which doesn't exist in super-studio (we proxy at `/api/director/variants`).

**After:** Fixed the URL. VariantGrid is already mounted in StudioPage. Users can now click "Generate variants" in Studio and see working parallel-layout results.

Files changed:
- `src/hooks/use-variants.ts` — URL fixed

## Hook URL audit (Turn 13)

Discovered 18 bare `/api/*` fetches in RD hooks and Studio components that didn't exist as routes in super-studio (they should have been `/api/director/*`). Silently 404'd before the rewrite.

Rewritten paths:
- `/api/what-if/*` → `/api/director/what-if/*`
- `/api/history/*` → `/api/director/history/*`
- `/api/budget/*` → `/api/director/budget/*`
- `/api/design-room` → `/api/director/design-room`
- `/api/generate-piece` → `/api/director/generate-piece`
- `/api/explain`, `/api/critique`, etc. → `/api/director/*`

Result: the 8 advanced panels now actually reach the backend when their buttons are clicked.

## SSE error recovery (Turn 14)

**Before:** Transient connection failure during generation → user sees "error" status, must manually restart.

**After:** `startDesignStream` retries up to 3 times with exponential backoff (500ms, 1500ms, 4000ms). Emits `progress` events with `stage: "reconnecting"` so UI can show "Reconnecting…" during retry. Falls through to final error only after all retries exhausted.

- `maxRetries` configurable; default 3
- Respects `AbortSignal` — aborted streams don't retry
- Only retries the initial connection; once events are yielded, mid-stream drop surfaces as error (can't safely replay partial state)

Files changed:
- `src/lib/director/streaming.ts` — extended; ~40 LOC added

## /generate → /studio cross-link (Turn 13)

**Before:** `/generate` had "Open in viewer →" and "Save as project" buttons.

**After:** Added "Refine in Studio →" button after generation completes. Uses scene bridge to send scene to Studio, navigates to `/studio`. Gives users a natural next step from quick generation to iterative refinement.

Files changed:
- `src/components/generate/PromptComposer.tsx` — added `RefineInStudioButton`

## Tests added (9 new)

| File | Tests | Purpose |
|---|---|---|
| `tests/phase2_5-fixes.test.ts` | 7 | Verifies GLB module loads; SavedRoomsList uses IDB; hooks use director proxies; cross-link button present |
| `tests/sse-retry.test.ts` | 2 | Retry success path + exhaustion path with backoff |
| `tests/e2e/golden-path.spec.ts` | 3 | Playwright end-to-end (not run by npm test; instructions in file) |

Phase 2 ended at 72 frontend tests; Phase 2.5 ends at **81 frontend + 77 backend = 158 total**.

## Utilization

| Codebase | Complete | Partial | Missing | Utilization |
|---|---|---|---|---|
| Room Director | 22 | 0 | 0 | **100%** |
| interior-studio | 17 | 0 | 0 | **100%** |
| Planner | 9 | 0 | 0 | **100%** |
| **Total** | **48** | **0** | **0** | **100%** |

See `UTILIZATION_AUDIT.md` for the feature-by-feature table.

## Not changed this phase

Deliberately deferred to Phase 3 (see `BACKLOG.md`):
- **Door/window CSG cutouts** — wall cutouts for real door/window openings
- **Design-token unification** — make RD's UI kit and planner's shadcn share a token family
- **Full Playwright suite** — beyond the 3 golden-path tests
