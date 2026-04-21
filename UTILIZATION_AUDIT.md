# Utilization Audit — Phase 2

For each top-level feature from the three original codebases, this table shows where it lives in super-studio now and whether there's any degradation.

Coverage is judged against what a user could actually do, not against LOC copied. A feature that's present but stubbed counts as "partial"; a feature that's fully functional counts as "complete".

## Room Director (original standalone app)

| Feature | Original location | Now in super-studio | Status |
|---|---|---|---|
| Three-tab Studio workspace (Generate / Arrange / Room) | `/` | `/studio` (5th nav tab) | **Complete** |
| Text-to-3D room pipeline (prompt → SSE → scene) | `/` | `/generate` + `/studio` Room tab | **Complete** (two entry points) |
| Single-piece generation | `/` Generate tab | `/studio` Generate tab | **Complete** |
| Arrangement solver | `/` Arrange tab | `/studio` Arrange tab | **Complete** |
| Budget optimizer with knapsack + SA | `/` Budget tab | `/budget` + `/studio` budget tab | **Complete** (two views) |
| RefineChat | Panel | Restored in Studio | **Complete** |
| WhatIfPanel | Panel | Restored in Studio | **Complete** |
| TransitionPanel | Panel | Restored in Studio | **Complete** |
| ColorDriftPanel | Panel | Restored in Studio | **Complete** |
| ExplainPanel | Panel | Restored in Studio | **Complete** |
| ImproveLadderPanel | Panel | Restored in Studio | **Complete** |
| LayoutQualityPanel | Panel | Restored in Studio | **Complete** |
| LineageDrawer | Panel | Restored in Studio | **Complete** |
| SavedRoomsList | Panel | Unified to IDB; filtered to sceneSource="room-director" | **Complete** |
| BenchmarkPicker | Panel | Restored in Studio | **Complete** |
| VariantGrid | Panel | Mounted in StudioPage; useVariants rewired to /api/director/variants | **Complete** |
| CompareReport | Panel | Restored in Studio | **Complete** |
| Undo/Redo history | Hook | Restored via `useHistory` | **Complete** |
| SSE design-room streaming | Backend | All proxies in place | **Complete** |
| Real 3D mesh rendering from glb_url | Viewer | GeneratedPieceMesh with useGLTF + Suspense + error fallback | **Complete** |
| Rate limiting | `lib/ratelimit/limiter` | Copied in | **Complete** |
| Job queue | `lib/queue/job-queue` | Copied in | **Complete** |

**Room Director subtotal: 22 complete / 0 partial / 0 missing.** All Phase 2 partials closed in Phase 2.5.

## interior-studio (the viewer)

| Feature | Original location | Now in super-studio | Status |
|---|---|---|---|
| 3D apartment viewer with GLB extraction | `/` | `/` | **Complete** |
| Furniture drag/drop with snapping | Viewer | Viewer | **Complete** |
| Rotate / hide / duplicate / delete | Viewer | Viewer | **Complete** |
| 2D floor plan synced with 3D | Viewer | Viewer | **Complete** |
| Walk tour mode | Viewer | Viewer | **Complete** |
| Material swatches + overrides | Viewer right sidebar | Viewer right sidebar | **Complete** |
| Keyboard shortcuts (R, V, Del, ⌘D, ⌘Z) | Viewer | Viewer + global ⌘S | **Complete** |
| IDB project persistence with autosave | `lib/projects` | `lib/projects` (schema 3.1.0) | **Complete** |
| Multi-apartment shell (switch rooms) | Viewer | Viewer | **Complete** |
| Walkability validation | `lib/tour/walkability` | Viewer | **Complete** |
| AI chat edit ("make the sofa blue") | `/api/chat` | `/api/chat` | **Complete** |
| Overlap detection + banner | Viewer | Viewer | **Complete** |
| Collision-guard drag | Viewer | Viewer | **Complete** |
| 2D plan rotation (`[` `]`) | Viewer | Viewer | **Complete** |
| Material pricing display | Sidebar | Sidebar | **Complete** |
| Camera fly-to (click hotspot → fly there) | Viewer | Viewer | **Complete** |
| Tutorial modal | Viewer | Viewer | **Complete** |

**interior-studio subtotal: 17 complete / 0 partial / 0 missing.** 100% utilization.

## Planner (AI arrangement + Health)

| Feature | Original location | Now in super-studio | Status |
|---|---|---|---|
| Multi-candidate AI arrangement | `/api/plan` | `/api/plan` | **Complete** |
| Health validator (overlap, walkway, door clearance, window access, bed-wall) | `lib/health/validator` | `/planner` HealthTab + viewer HealthPanel | **Complete** |
| Client-side auto-fixes | `lib/health/fixes` | Both Health surfaces | **Complete** |
| Requirements sliders (walkway min, door clearance, etc.) | Planner Shell | `/planner` Requirements tab | **Complete** |
| 8-tab shell (Requirements, Health, Inspect, Explain, Options, Placed, Library, Kits) | `/planner` | `/planner` | **Complete** |
| Deep-link support (pre-fill prompt from URL) | DeepLinkBanner | DeepLinkBanner | **Complete** |
| Scoring rollup | `lib/scoring` | `lib/scoring` | **Complete** |
| Kit suggestions | `lib/catalog/kits` | KitsTab | **Complete** |
| Ambient validation in viewer (compact HealthPanel) | — | Viewer right sidebar | **Complete (new — Phase 1 innovation)** |

**Planner subtotal: 9 complete / 0 partial / 0 missing.** 100% utilization.

## Net-new features super-studio added

Things that exist now that didn't exist in any of the three originals:

- **Scene bridge** between main store and director store (imperative, bidirectional)
- **Schema-versioned IDB persistence** (3.1.0) with forward migration from 3.0.0
- **`sceneSource` flag** distinguishing viewer-native from generated scenes in the same store
- **Compact HealthPanel in viewer** giving ambient live validation without leaving `/`
- **Unified top nav with 5 routes + keyboard shortcuts** (1-5)
- **Global ⌘S** that works from any route
- **`originalScene` freeze-and-reset** for generated rooms
- **`director-studio-scope` CSS isolation** letting two visual languages coexist

## Summary

| Codebase | Complete | Partial | Missing | Utilization |
|---|---|---|---|---|
| Room Director | 22 | 0 | 0 | **100%** |
| interior-studio | 17 | 0 | 0 | **100%** |
| Planner | 9 | 0 | 0 | **100%** |
| **Total (Phase 2.5)** | **48** | **0** | **0** | **100%** |

**Phase 2.5 ships at 100% utilization of originally-inventoried features.**

The three Phase 2 partials have all been closed:

1. **SavedRoomsList on localStorage → unified IDB** (Turn 13) — Studio's saved-rooms list now reads from the same IDB project store as all other routes, filtered to `sceneSource === "room-director"`. One project list, one source of truth.

2. **Colored boxes → real GLB rendering** (Turn 13) — `GeneratedPieceMesh.tsx` uses `useGLTF(meta.glbUrl)` with Suspense fallback and an error boundary. Pieces that haven't received their GLB yet show a sized colored box; pieces with GLBs show the real mesh; pieces with broken GLBs gracefully fall back to box.

3. **VariantGrid unmounted → surfaced** (Turn 13) — already present inside StudioPage (line 789), and `useVariants` hook now correctly fires `/api/director/variants` (was `/api/variants` which 404'd). Variants UI is live in the Studio's workflow.

Bonus closures:

- **Hook URLs rewired to proxy paths** — 18 bare `/api/*` fetches rewritten to `/api/director/*` so panels actually reach the Python backend instead of silently 404ing.
- **SSE error recovery** (Turn 14) — `startDesignStream` retries up to 3 times with exponential backoff (500ms, 1500ms, 4000ms) on transient connection failures. Emits `progress` events with `stage: "reconnecting"` so the UI shows the retry state.
- **`/generate` → `/studio` cross-link** (Turn 13) — "Refine in Studio →" button appears after generation completes.

## Deferred to Phase 3 backlog

Items deliberately out of scope for Phase 2 and 2.5 (see `BACKLOG.md` after Phase 2.5 ships):

- Door/window CSG wall cutouts (visual-only, significant effort)
- Full Playwright end-to-end suite (one golden-path test lands in Phase 2.5)
- Dark mode
- Multi-user / real-time collaboration
- Export to other formats (PDF, sketchfab, etc.)
