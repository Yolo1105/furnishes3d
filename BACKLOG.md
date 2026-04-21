# Backlog — Deferred to Phase 3

Items explicitly out of scope for Phase 2.5 final. Listed with context so whoever takes these on has enough to plan.

## 1. Door/window CSG wall cutouts

**Current:** Generated scenes show doors and windows as thin colored rectangles overlaid on the wall. Walkability validation reads opening data correctly, but visually the wall is still continuous.

**Target:** Real wall cutouts via CSG. Door openings remove wall material; window openings remove upper wall material.

**Effort:** ~1 day. Options: `three-bvh-csg` library (~200KB bundle add), custom shader, or pre-computed wall segments with manual gaps.

**Location:** `src/components/viewer/GeneratedApartment.tsx`.

## 2. Design-token unification

**Current:** Viewer/Generate/Planner/Budget use cream palette; `/studio` uses RD's dark-neutral palette via `.director-studio-scope`. Both work; switching routes feels like switching apps.

**Target:** Shared token primitives in `src/app/tokens.css`; each scope maps its named tokens to shared primitives.

**Risk:** Visual regression across 5 routes — needs browser-based visual-diff verification.

**Effort:** ~half day of work, half day of visual verification.

## 3. Full Playwright suite

**Current:** 3 tests in `tests/e2e/golden-path.spec.ts` covering navigation + shortcuts + bridge visibility. Deps not installed.

**Target:** Full journey coverage — generate → save → reload → edit → plan → budget → walk tour, plus keyboard shortcuts, undo/redo, drag behavior, visual regression baselines.

**Effort:** 1-2 days with CI integration.

**Location:** Expand `tests/e2e/`, add `playwright.config.ts`, add `@playwright/test` to devDependencies.

## 4. Scene restore UI

**Current:** `originalScene` snapshot is frozen at first save. `resetToOriginalScene()` is exported but has no UI.

**Target:** "Reset to original" button in viewer right sidebar when project has generated baseline.

**Effort:** ~1 hour.

**Location:** `src/components/viewer/RightSidebar.tsx`.

## 5. Generated mesh caching

**Current:** `useGLTF` caches per-URL but generated GLBs often have signed URLs with expiry. Reloading a saved generated project re-downloads every mesh.

**Target:** IndexedDB blob cache keyed by piece ID.

**Effort:** ~half day.

**Location:** New `src/lib/glb-cache.ts`.

## 6. Multi-tab coordination

**Current:** Two browser tabs of super-studio operate independently. Autosave races possible (last-write-wins without warning).

**Target:** BroadcastChannel-based tab coordination.

**Effort:** ~half day.

**Location:** `src/lib/projects/useAutoSave.ts`.

## 7. Export formats

**Current:** IDB-only. No export.

**Target:** JSON (sharing), glTF (external viewers), PDF floor plan.

**Effort:** ~1 day per format.

## 8. Real-time collaboration

**Current:** Single-user, local-only.

**Target:** Y.js-style CRDT collaboration, share links, comments.

**Effort:** 2-4 weeks. Major architectural change. Defer unless strong user demand.

## 9. Dark mode

**Current:** Light palette only.

**Target:** System-preference-aware dark mode.

**Effort:** 1-2 days if tokens unified first (item 2).

## 10. Planner upgrades

Items from original Planner roadmap:
- Style transfer across rooms
- Sun-direction optimization (natural-light aware placement)
- Accessibility mode (wheelchair turning radius, grab bar placement)

**Effort:** ~3-5 days each. Lives in `src/lib/ai-planner/` extending existing validator.
