# Super Studio

A unified interior design application merging three previously-separate codebases:

- **Room Director** — text-to-3D room generation pipeline (Python backend + Studio workspace UI)
- **interior-studio** — apartment viewer, furniture drag/rotate/snap, 2D plan, walk tour
- **Planner** — AI arrangement + Health validator + client-side auto-fixes

One app, **five routes**, two scene stores with explicit bridge, shared persistence, shared styling.

---

## Quick start

### 1. Install Node deps
```bash
npm install
```

### 2. Install Python backend deps
```bash
cd room-director-api
python3 -m pip install -r requirements.txt
```

### 3. Environment variables
Copy `.env.example` to `.env.local` and fill in:
```
ANTHROPIC_API_KEY=sk-ant-...
FAL_KEY=...                    # for Room Director mesh generation
ROOM_DIRECTOR_API_URL=http://localhost:8001
```

### 4. Run the Python backend
```bash
cd room-director-api
uvicorn app.main:app --port 8001
```

### 5. Run the Next.js app
```bash
npm run dev
# → http://localhost:3000
```

---

## The five routes

| Route | Purpose |
|-------|---------|
| `/` | **Viewer** — interactive 3D apartment, drag/rotate furniture, Health panel in sidebar |
| `/generate` | **Generate** — quick-mode: describe a room in natural language, watch AI build it live |
| `/studio` | **Studio** — full Room Director workspace with 3 tabs (Generate/Arrange/Room) + 8 advanced panels |
| `/planner` | **Planner** — AI arrangement engine + Requirements sliders + 8-tab shell |
| `/budget` | **Budget** — optimize a furniture basket under a budget from the 91k-row catalog |

### Keyboard shortcuts
- `1/2/3/4/5` switch routes
- `⌘S` save from anywhere
- `R` rotate selected item 90° (in viewer)
- `V` toggle visibility
- `⌘Z` undo, `⇧⌘Z` redo
- `[ ]` rotate 2D plan
- `Esc` deselect

### Scene bridge
The **"Open in Studio →"** and **"← Save to viewer"** buttons in the top nav move scene state between the viewer and Studio. These are one-shot imperative transfers (not reactive sync) — click explicitly when you want to move the scene.

---

## Testing

**Frontend (81 vitest tests):**
```bash
npm test
```

**End-to-end (3 Playwright tests):** see `tests/e2e/golden-path.spec.ts` for setup instructions

**Backend (77 pytest tests):**
```bash
cd room-director-api && python3 -m pytest tests/
```

---

## Architecture

See `UNIFIED_ARCHITECTURE.md` for the detailed picture and `UTILIZATION_AUDIT.md` for the feature coverage comparison against the three original codebases.

### Key invariants

- **One canonical `FurnitureItem` type** — interior-studio's shape, used by Viewer/Generate/Planner/Budget
- **One canonical `AssembledScene` (Zod)** in `src/lib/director/schema.ts` — used by bridge + generation
- **RD-native plain-TS types** in `src/lib/director/rd-native-schema.ts` — used only by Studio code
- **The adapter** at `src/lib/director/adapter.ts` is the only place where coordinate systems meet (with correct axis swap, documented)
- **Two scene stores coexist**:
  - `useStore` — Viewer/Generate/Planner (main)
  - `useDirectorSceneStore` — Studio (imported from RD)
  - Connected only by the imperative `sceneBridge.ts`
- **Two Zustand planner stores coexist**:
  - `useStore` — scene data
  - `usePlannerStore` — planner UI flags + requirements
- **`sceneSource` flag** — `"viewer" | "room-director"` tells `Scene.tsx` which apartment path to render
- **Schema-versioned persistence** — projects on IDB at schema 3.1.0 with forward migration from 3.0.0

---

## Development notes

### Coordinate systems
Room Director backend and RD-native schema use `(x, y=depth, z=UP)` with `Dimensions{length, width, height}` and `Rotation{z_angle: degrees}`.
Interior-studio uses `(x, y=UP, z=depth)` with `{width, depth, height}` and `rotation: 0|90|180|270`.
The adapter handles all swaps in one place.

### Two visual languages
Viewer/Generate/Planner/Budget render in interior-studio's cream aesthetic (`#FDF8F3` background, `#5C4A3A` text, `#C4915A` accent).
Studio renders under `.director-studio-scope` with RD's original tokens via CSS variables.
Both work correctly in the same session; switching routes swaps the visual language cleanly.

### Deferred Python backend
Next.js proxies ~27 endpoints to Python at `ROOM_DIRECTOR_API_URL`. If unset or down, proxies return 503 with `available: false`. UI degrades gracefully.

### Namespace conventions
- `src/components/ui/*` — shadcn components (planner uses these)
- `src/components/studio-ui/*` — Room Director's Studio UI kit (namespaced to avoid collision)
- `src/components/studio/*` — Room Director's Studio components (generate/arrange/room/budget/shared + scene subdir)
- `src/components/viewer/*`, `src/components/generate/*`, `src/components/planner/*`, `src/components/budget/*`, `src/components/shared/*` — per-route components

---

## Phase history

- **Phase 1** (turns 1-8) — merged interior-studio + Planner + Room Director API proxies. Four routes, 128 tests.
- **Phase 2** (turns 9-12) — restored Room Director Studio at `/studio`. Five routes, 149 tests, 94% feature utilization.
- **Phase 2.5** (turns 13-14) — unified project lists, real GLB rendering, variants UI surfaced, SSE retry, Playwright golden-path test. **100% feature utilization**, 161 tests (81 vitest + 3 Playwright + 77 pytest).

