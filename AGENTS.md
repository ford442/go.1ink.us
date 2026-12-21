# AGENTS.md

## Project Overview

**go.1ink.us** is a React-based project portfolio dashboard that showcases web projects with a premium, immersive "terminal OS" user experience: 3D holographic project cards, a command-line interface, an Omni Command Palette, an interactive force-graph map view, and dynamic backgrounds/theming.

This is a single-page application (SPA) built with modern React patterns, served as a static site.

---

## Technology Stack

| Category | Technology | Version |
|----------|------------|---------|
| Framework | React | ^19.2.0 |
| Build Tool | Vite | ^7.2.4 |
| Styling | Tailwind CSS | ^4.1.18 |
| CSS Processing | PostCSS with @tailwindcss/postcss | ^8.5.6 |
| Animation | Framer Motion | ^12.40.0 |
| Map View | react-force-graph-2d | ^1.29.1 |
| Linting | ESLint | ^9.39.1 |
| Types | TypeScript (100% of `src/` — see TypeScript Migration) | ^7.0.2 |
| WASM visual core (optional) | C++20 via Emscripten + CMake (`packages/visual-core/`; prebuilt `.wasm` committed) | Emscripten 4.0.15 (pinned in `packages/visual-core/EMSDK_VERSION`, shared by every C++ package) |
| WASM orbit core (SGP4) | C++20 via Emscripten + CMake (`packages/orbit-core/`; prebuilt `.wasm` committed) | same pin |
| Deployment | Python + Paramiko (SFTP) | - |
| Deployment | Python (HTTP upload to storage.noahcohn.com) | - |

Every file under `src/` is TypeScript (`.ts`/`.tsx`); see "TypeScript
Migration" below for how that happened and the conventions to keep it that
way.

---

## Project Structure

```
go.1ink.us/
├── index.html                 # Entry HTML file
├── package.json               # NPM dependencies and scripts
├── vite.config.ts             # Vite configuration with custom plugin
├── tailwind.config.ts         # Tailwind CSS theme extensions
├── postcss.config.ts          # PostCSS plugins config
├── eslint.config.ts           # ESLint flat config
├── tsconfig.json              # TypeScript config (see TypeScript Migration below)
├── AGENTS.md                  # Project architecture and contributor guidance
├── README.md                  # Project overview and setup
├── .clangd                    # Points clangd at each C++ package's build/compile_commands.json (C++ only)
├── assets-source/             # Source images for optimized project assets
├── e2e/                       # Playwright smoke, accessibility, and keyboard tests
├── packages/visual-core/      # C++ simulation core for the WASM visuals backend (see Ambient visuals)
│   ├── CMakeLists.txt         # emcmake build; CMAKE_EXPORT_COMPILE_COMMANDS=ON
│   ├── EMSDK_VERSION          # Pinned Emscripten version (CI + build:wasm)
│   ├── include/visual_core.h  # C API + draw-list ABI (mirrored in src/lib/visuals/wasm/visualCoreAbi.ts)
│   └── src/*.cpp, *.h         # Particle network, starfield, matrix rain ports
├── packages/orbit-core/       # C++ SGP4/SDP4 propagator for Orbital Ops (see Ground station / Orbital Ops)
│   ├── include/orbit_core.h   # C API (mirrored in src/lib/orbitCore/orbitCoreAbi.ts)
│   ├── src/sgp4.cpp, tle.cpp  # Port of the Vallado et al. (AIAA 2006-6753) reference; see NOTICE
│   └── test/                  # SGP4-VER.TLE + tcppver.out, the published verification set
├── public/                    # Static assets, PWA icons, project images, 1200×630 share images (images/og/), looping clips (videos/)
├── scripts/                   # Deployment, validation, build, and unit-test scripts
├── src/                       # Source code
│   ├── main.tsx               # React entry point
│   ├── app/                   # App composition and app-level styles
│   ├── components/            # UI, card layouts, overlays, maps, and orbital panels
│   ├── data/                  # projects.json, project.schema.json (the schema), generated project.types.ts, health snapshot
│   ├── effects/               # Canvas-based visual effects
│   ├── ground/                # Ground-station and orbital calculations
│   ├── hooks/                 # React state and behavior hooks
│   ├── lib/                   # Domain utilities, commands, and visual engines (lib/gpu/: the page's shared WebGPU adapter/device)
│   ├── styles/                # Global stylesheet entry point
│   ├── constants.ts           # Single runtime + validation source for categories/tags
│   └── types.ts               # Shared domain types (Project, Category, DisplayMode, …)
└── vite-plugins/              # Vite build-time plugins
    ├── catalog/               # Catalog pipeline: schema -> types emitter, Ajv validator, rules.ts, share-page + sitemap renderers
    ├── projectSchema.ts       # Validates the catalog and keeps project.types.ts fresh (build fails / dev error overlay)
    ├── projectPages.ts        # Emits /p/<slug>/index.html + sitemap.xml
    └── noscriptCatalog.ts     # <noscript> app list in index.html
```

---

## Build and Development Commands

**Compile pipeline:** The JS app has **no** `compile_commands.json`, CMake, or native toolchain: its sole compile step is **Vite 7** (Rollup for production). Never add a root `compile_commands.json` pointing at `src/` — clangd would fight Vite. The two C++ packages, `packages/visual-core/` and `packages/orbit-core/`, each have their own CMake build and *do* generate `compile_commands.json` (gitignored, in `packages/<name>/build/`, where the root `.clangd` points per package). Their outputs, `src/lib/visuals/wasm/visual-core.wasm` and `src/lib/orbitCore/orbit-core.wasm`, are committed prebuilt, so `npm run build` works on a machine without Emscripten. They are separate modules on purpose: each is fetched only by the feature that uses it, so neither grows the other.

```bash
# Rebuild the WASM visual core after changing packages/visual-core (needs the pinned Emscripten
# on PATH: source emsdk_env.sh). Runs, in effect:
#   emcmake cmake -S packages/visual-core -B packages/visual-core/build -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
#   cmake --build packages/visual-core/build
# then copies visual_core.wasm to src/lib/visuals/wasm/visual-core.wasm (commit it); the same
# for packages/orbit-core -> src/lib/orbitCore/orbit-core.wasm. Name a package to build just one:
#   npm run build:wasm -- orbit-core
npm run build:wasm

# IDE-only, no Emscripten: native configure with the host compiler, just for clangd's compile_commands.json
cmake -S packages/visual-core -B packages/visual-core/build

# JS engines vs. WASM core (and the WebGPU engines' CPU side), per-tick cost under Node (no-op canvas)
npm run bench:visual-core

# Worker frame time per engine tier (js / wasm / webgpu) in a real browser, Full mode.
# Needs a build; run it headed on the hardware in question (see "WebGPU engines" below)
npm run build && npm run bench:visual-gpu -- --headed
```

```bash
# Install dependencies
npm install

# Start development server (http://localhost:5173)
npm run dev

# Build for production (outputs to dist/)
# prebuild: optimize-images | postbuild: check-bundle-budget
npm run build

# Preview production build locally (strict port, host exposed)
npm run preview

# Regenerate WebP/AVIF assets (and 1200×630 share images in public/images/og/) from assets-source/
npm run optimize-images

# Validate the catalog: schema + catalog rules + files on disk, and that the generated types are fresh
npm run validate:projects

# Regenerate src/data/project.types.ts from src/data/project.schema.json (commit the result;
# `npm run gen:schema -- --check` only reports staleness)
npm run gen:schema

# Refresh stale browserslist data (run periodically / in CI)
npm run browserslist:update

# Run ESLint
npm run lint

# Type-check the whole tree — src/ plus tooling config (see TypeScript Migration below)
npm run typecheck

# Playwright smoke tests (requires build + preview server)
npm run test:e2e
```

### CI

GitHub Actions (`.github/workflows/ci.yml`) runs on every PR and push to `main`:

1. `npm ci` → `lint` → `typecheck` → `build`
2. Playwright smoke tests against the production preview server

Branch protection should require the **CI** checks to pass before merge.

The same workflow also runs **every 6 hours** (`schedule`) and on demand
(`workflow_dispatch`, the "Run workflow" button). Those runs execute the full
CI against the latest `main` commit and then redeploy it, so the catalog health
and deploy dates baked into the bundle (see "Catalog reachability") are never
older than the last scheduled run. Just before deploying, the e2e job runs
`npm run check:health` and rebuilds; the tests themselves run against the
committed snapshot so a project being down never fails CI. Scheduled runs share
the `ci-refs/heads/main` concurrency group with pushes, so deploys never race.
Scheduled workflows only run from the default branch, and GitHub disables them
after 60 days without repo activity.

`.github/workflows/wasm.yml` is an **optional** job that only runs when a C++ package (`packages/visual-core/**`, `packages/orbit-core/**`) or its WASM adapter changes: it installs the pinned Emscripten, runs `npm run build:wasm`, fails if either committed `.wasm` differs from what the sources build (each build is byte-for-byte deterministic for a given Emscripten version), then runs `npm run test:unit` (including the SGP4 verification set) against the fresh binaries. Don't make it a required check — path filtering means it doesn't report on unrelated PRs. The main CI's `test:unit` runs the same verification against the committed binary on every PR.

---

### Bundle budget

Production build enforces an **initial JS gzip budget of 132 KB** (entry + modulepreloaded vendor chunks) via `scripts/check-bundle-budget.mjs`. Actual is ~131.3 KB with the committed health seed (~131.4 KB once CI's snapshot carries a deploy date for every project; the bundle was 131.9 KB before the runtime catalog validator moved to build time — see "Data Model"). The WebGPU ambient tier added ~0.5 KB of host-side code (the opt-in hook, engine ceiling and backend selection; its engines, shaders and adapter probe are all lazy), which leaves ~0.6 KB of headroom. History: it was ~129.6 KB before the WASM visual core (which added ~0.3 KB of host-side selection code), and explicit per-project `category` fields plus rewritten descriptions added ~0.3 KB more, since catalog data ships in the entry chunk. That pushed it over the old 130 KB budget (raised to 131 KB); then per-project deploy dates in the bundled health snapshot, the `test-only` status, deploy-date ordering for "Recently Updated" and the `requires`/`testUrl` wrappers pushed a fully populated CI build ~50 B past 131 KB, so it was raised to 132 KB. Remember that **a populated CI snapshot is larger than the committed seed** — measure with every project's `lastModified` filled in, or the scheduled deploy can fail the budget check. Check the build output before adding anything eager. Heavy views are code-split with `React.lazy`:

| Chunk | Loads when |
|-------|------------|
| `SystemMap` + `vendor-force-graph` | Map view opened |
| `SystemConstellation` | Constellation view opened (`SystemConstellationWebGL` is the WebGL orchestrator; its scene pieces — `StarNode`, `CameraRig` fly-to, links, canvas, fallback banner — live in `components/constellation/` and are shared with the WebGPU globe) |
| `SystemConstellationGpu` + `vendor-webgpu` | WebGPU constellation selected on a capable adapter (not precached) |
| `sharedGpu` (`lib/gpu/sharedGpu.ts`, ~0.4 KB gzip) | The constellation's capability probe, or Full mode with the WebGPU ambient opt-in |
| `loadGpuCore` (WGSL + WebGPU engines, ~4.8 KB gzip) | Imported by the visuals worker on the first layer that requests `'webgpu'`, i.e. Full mode + opt-in + a hardware adapter on the page. Not precached (`globIgnores`) |
| `HoloTerminal` | Holo terminal opened |
| `ProjectQuickView` | A project quick view opened |
| `MatrixRain` | Matrix mode enabled |
| `OmniPalette` / `Screensaver` / `ShortcutCheatsheet` | First open / idle / cheatsheet |
| `MissionControlPanel` | Mission Control opened (Omni, `ops` terminal command, or `SystemOverlays`) |
| `OrbitalOpsPanel` + `orbitalOps` (propagator/pass half of `src/ground/`, plus the orbit-core adapter; Rollup may name this shared chunk after `orbitCoreStore`) | Orbital Ops opened (Omni, `orbital` command), or first `passes`/`horizon`/`station` command (`orbitalTerminal`) |
| `ConstellationOrbitalOverlay` | Constellation view opened (HUD over 3D, pass table under the 2D fallback) |
| `EmptyState` | A search/filter matches nothing |
| `ProjectRequirementsBadge` + `capabilities` | A rendered project declares `requires` (the eager `ProjectRequirementsBadge` wrapper in `ProjectMetaBadges.tsx` renders nothing otherwise). `capabilities` (feature detection + `CAPABILITY_LABELS`) is shared with the lazy quick view |
| `ProjectBuildLinks` | A rendered project has a `testUrl` |
| `vendor-motion` (`framer-motion`) | Only with `ShortcutCheatsheet` — no longer on the critical path |
| `loadVisualCore` (WASM adapter) + `visual-core-*.wasm` (~10 KB gzip) | Imported/fetched by the visuals worker on the first layer that requests the WASM core (Full mode only). The `.wasm` is never preloaded (the budget script fails if `index.html` references one) and never precached by the service worker; a runtime cache rule keeps it after first use |
| `orbit-core-*.wasm` (~20 KB gzip; adapter ships in the `orbitalOps` chunk) | Fetched once per page by `lib/orbitCore/orbitCoreStore.ts` when Orbital Ops, the constellation overlays or the `passes`/`horizon` commands run *and* the catalog has a TLE orbit (`needsOrbitCore`). Same rules: never preloaded, never precached, runtime-cached after first use. Until it arrives (or if it fails) tracks stay Keplerian+J2 |

`vite.config.ts` sets `manualChunks` for `vendor-react` and `vendor-motion`, `sourcemap: false` in prod, and `reportCompressedSize: true`. `react-force-graph-2d` ships inside the lazy `SystemMap` chunk (not preloaded).

`framer-motion` was previously pulled into the entry bundle because `MainContent`, `Toast`, and `SystemOverlays` imported it eagerly (~41 KB gzip). `MainContent.tsx` was split into `src/components/MainContent/` (`MainContent.tsx` orchestrator, `ViewToolbar`, `ProjectGridView`, `Pagination`, `EmptyState`, `useGridPerspective`; `EmptyState` is now lazy too), and the card-grid entrance/hover animation and `Toast` enter/exit now use CSS keyframes in `App.css` (`animate-card-enter`, `animate-slide-in-right` / `animate-fade-out-right`) instead of `motion.div`/`AnimatePresence`. `ShortcutCheatsheet` is the only remaining `framer-motion` consumer and is already behind a lazy boundary, so `vendor-motion` no longer ships until it's opened.

---

## Code Style Guidelines

### TypeScript/React Conventions

1. **Module Type**: ESM (`"type": "module"` in package.json)
2. **File Extensions**: Use `.tsx` for React components, `.ts` for everything else
3. **Imports**: Group by external deps, then internal modules
4. **Hooks Order**: `useState`, `useMemo`, `useEffect`, `useRef`
5. **Event Handlers**: Prefix with `handle` (e.g., `handleMouseMove`)

### CSS Conventions

1. **Tailwind First**: Use Tailwind utilities for layout and common styles
2. **Custom CSS**: Place complex animations and 3D effects in the `app/App.*.css` partials (imported by `App.css`), grouped by responsibility; keep each partial well under 700 lines
3. **CSS Variables**: Use for dynamic values (e.g., `--mouse-x`, `--mouse-y`)
4. **Class Naming**: Use kebab-case for custom CSS classes

### Performance Patterns

1. **Memoization**: Use `useMemo` for expensive computations (e.g., `filteredProjects`); `useCallback` for handlers threaded into memoized context values
2. **Regex Caching**: Create regex outside render loops
3. **Media Queries**: Check `hover: hover` and `prefers-reduced-motion` before enabling effects
4. **will-change**: Apply to elements with frequent transforms
5. **Context Domain Isolation**: Read from the narrowest context hook you need (see Context Architecture) rather than a broader one, so unrelated state changes don't re-render your component

### Performance Modes

`src/lib/performanceMode.ts` resolves a `PerformanceMode` preference (`auto | full | balanced | lite | random`, persisted to `localStorage` under `curator_perf`) into an effective mode and a `PerformanceFlags` object of 14 booleans (`starfield`, `particleNetwork`, `matrixRain`, `customCursor`, `warpTransition`, `cursorTrail`, `parallaxGrids`, `scrollVelocity`, `filmGrain`, `radarHud`, `card3d`, `floatingDebris`, `ambientOrbs`, `constellation3d`) gating individual visual-effect layers. `prefers-reduced-motion` and an explicit `lite`/`full`/`balanced`/`random` preference are hard floors that always win over `auto`'s device-based detection.

**Auto Detection Defaults**:
- `auto` detection prioritizes 60 FPS readability and smoothness: typical desktops and laptops (<= 8 cores or < 16GB RAM), as well as mobile/touch pointers, default to `balanced` (or `lite` if cores <= 2, saveData enabled, or reduced-motion requested).
- Only dedicated high-end workstations (12+ cores, >= 16GB RAM) detect `full` by default.
- Users can switch explicitly to `full` anytime via the header `PERF` button, Omni Palette (`Cmd+K` -> `Performance: Full`), or terminal (`perf full`).

**Card motion is opt-in** (the `card3d` flag): it covers the 3D tilt, the idle float (`animate-float-idle`), hover lift/scale, the sibling blur/dim while hovering a card, and the `DecryptText` title scramble. `card3d` is `false` in `balanced` and `lite`, and `resolvePerformanceFlags(preference, effectiveMode)` forces it `false` whenever the preference is `auto` — even if hardware detection lands on `full` — so a fresh visitor always gets still, readable, clickable cards. It turns on only when someone explicitly picks `full` (or a `random` roll includes it) *and* `prefers-reduced-motion` is not set (`isCardMotionEnabled`). Gate any new moving-card effect the same way:
- React: `useCardMotion()` (`hooks/useCardMotion.ts`).
- Pure CSS: `usePerformanceMode` sets `html[data-card-motion="on" | "off"]`; `App.base.css` cancels the Tailwind `hover:-translate-y-*` lifts unless it is `on`, and only applies the `.card-3d:hover` lift under `[data-card-motion="on"]`.

**Dense Layout Effect Gating**:
- In `dense` catalog mode, heavy DOM/canvas overhead (`card3d` command table tilt perspective and `ConstellationOverlay` tag network lines) is automatically suppressed unless the user is explicitly in `full` mode or has rolled those flags in `random` mode.

`random` mode rolls a weighted, session-stable subset instead of a fixed preset — variety without running every effect at once:

- Flags are grouped into three tiers with independent per-flag roll chances: cheap ambient (`starfield`, `filmGrain`, `parallaxGrids`, 80%), medium (`cursorTrail`, `card3d`, `ambientOrbs`, `floatingDebris`, `radarHud`, 50%), heavy (`particleNetwork`, `matrixRain`, `constellation3d`, `warpTransition`, `scrollVelocity`, `customCursor`, 30%).
- The result is clamped to 6-8 active flags (topping up from cheap tiers first if under, trimming from heavy tiers first if over) so a roll is never all-off or effectively `full`.
- The roll is persisted to `sessionStorage` (`curator_perf_random_roll`, not `localStorage`) so a page refresh keeps the same combination, while a new tab/session gets a fresh one.
- The terminal `reroll` command (alias `fx-reroll`) and the 🎲 Omni Palette entry clear the session roll, generate a new one, and switch `performanceMode` to `random` if it wasn't already. `prefers-reduced-motion` still forces `lite` regardless of reroll.

---

## Deployment Process

### Production Build

```bash
npm run build
```

Output goes to `dist/` directory.

### Deploy to Server

```bash
python scripts/deploy.py
```

**Deployment Details:**
- Zips `dist/` and uploads it via HTTPS to `storage.noahcohn.com`
- The remote server extracts the archive and pushes the files to the production server (`go.1ink.us/`) over its own persistent connection
- No SFTP passwords or other credentials are stored in this repo

---

## Architecture Deep Dive

### State Management

- **Local State Only**: No external state management library
- **URL Sync**: Filter, search, sort, and view mode sync to URL params (`?filters=&q=&sort=&view=`) for deep linking
- **View Transitions**: Uses `document.startViewTransition` for smooth UI updates

### App.tsx as Composition Root

`App.tsx` (254 LOC, down from 786 before this refactor) no longer owns most of its state and
side effects directly — it calls a set of focused hooks under `src/hooks/`
and wires their results together, then hands seven memoized values to
`AppProviders`:

| Hook | Owns |
|---|---|
| `usePersistedState(key, default, opts)` | generic localStorage-backed `useState` (used for sound/CRT/matrix/theme) |
| `useUrlSyncedFilters()` | filters/search/sort/view, synced both ways with the URL (`?filters=&q=&sort=&view=`) and `view` additionally to localStorage |
| `useIdleProtocol({ timeoutMs, isBooting })` | activity tracking + the 60s idle flag that triggers the screensaver |
| `useToasts()` | toast queue |
| `useFavorites({ isLockdown, addToast, addActivityLog })` | favorites list (persisted) + drag-and-drop reordering |
| `useQuickViewModal({ isLockdown, addToast, addActivityLog, setIsWarping, warpTransition })` | quick-view modal open/close, performance-gated warp transition, image reset, focus trap, body scroll lock |
| `useContextMenu()` | right-click context menu open/close + outside-click dismissal |
| `useLayoutGlitchTransition(displayMode)` | the brief glitch animation played on layout switch |
| `usePagination({ displayMode, activeFilters, searchQuery, sortOption })` | current page, items-per-page, and keyboard-focused card index |
| `useAppFeatures(...)` | wires `useProjectBrowser`, `useTerminalController`, `useGlobalShortcuts`, and `useBackgroundEffects` together — the four hooks that derive behavior from persisted/URL state rather than owning their own |
| `useAppProviderValues(...)` | builds the seven memoized context values (see below) from everything else `App.tsx` assembled |

`App.tsx` itself is left owning only what doesn't cleanly belong in one of
the above: `hoveredTag`, `isMobileFiltersOpen`, `isGodMode`, `randomSeed`,
`isOmniOpen`, `isLockdown`, `isWarping`, `changeTheme`, `handleCopyLink`,
`handleDisplayModeChange`, and the scroll-velocity/sound/theme side-effect
`useEffect`s — plus the JSX shell.

### Context Architecture

All state is still owned by `app/App.tsx` (no external store), but it is
**not** exposed through one flat context. `app/context/` splits it into
thirteen domain-scoped contexts so a component only re-renders when the
domain — or the state/actions half of a domain — it actually reads changes:

| Context | File | Holds | Typical consumers |
|---|---|---|---|
| `SettingsContext` | `context/SettingsContext.ts` | theme, CRT, matrix rain, sound, display mode, god mode | `CommandHeader`, `BackgroundElements`, `MainContent` |
| `BrowserContext` | `context/BrowserContext.ts` | hot state: search, filters, sort, pagination, filtered/paginated projects, favorites list, drag ids | `Sidebar`, `MainContent`, `SystemMap`, `SystemConstellation` |
| `BrowserActionsContext` | `context/BrowserContext.ts` | stable actions for the domain above: `toggleFilter`, `toggleFavorite`, `handlePageChange`, drag handlers, setters | `Sidebar`, `MainContent`, `ProjectQuickView`, `ContextMenu`, `useVoiceCommand` |
| `CatalogCountsContext` | `context/CatalogCountsContext.ts` | `totalProjects`, `totalFavorites` — catalog-wide counts, independent of search/filter | `LoadoutPanel`, `CommandHeader` |
| `LoadoutContext` | `context/LoadoutContext.ts` | loadout list, active id, CRUD, import/export/share | `LoadoutPanel` |
| `TerminalContext` | `context/TerminalContext.ts` | terminal/holo-terminal open state, history, input | `TerminalBar`, `HoloTerminal` |
| `OverlayToastContext` | `context/OverlayToastContext.ts` | toast queue | `SystemOverlays`, `useVoiceCommand` |
| `OverlayModalContext` | `context/OverlayModalContext.ts` | quick-view modal: selected project, open/close, image-loaded state | `ProjectQuickView`, `Sidebar`, `SystemMap`, `SystemConstellation`, `MainContent` |
| `OverlayContextMenuContext` | `context/OverlayContextMenuContext.ts` | right-click context menu state | `ContextMenu`, `MainContent` |
| `OverlayChromeContext` | `context/OverlayChromeContext.ts` | omni palette, lockdown, idle, data mode, cheatsheet, warp, click effects | `SystemOverlays`, `CommandHeader`, `BackgroundElements`, `ContextMenu` |
| `EffectsContext` | `context/EffectsContext.ts` | background refs only (starfield/grids/cursor-trail canvas) + performance flags — stable for the app's lifetime | `BackgroundElements` |
| `ActivityContext` | `context/ActivityContext.ts` | boot sequence + running activity log | `BootScreen`, `Sidebar`, `ActivityFeed` |
| `GroundStationContext` | `context/GroundStationContext.ts` | active ground station, its derived frame, geolocation request status | `OrbitalOps/StationPicker`, `OrbitalOpsPanel`, `ConstellationOrbitalOverlay` |

`EffectsContext` is deliberately split off from boot/activity-log state
(`ActivityContext`), even though an early proposal grouped them: typing
in the search box calls `addActivityLog` once the query is 3+ characters,
so bundling that with the starfield/grid refs would re-render the
background on every few keystrokes. For the same reason, `GroundStationContext`
is its own domain rather than folded into `EffectsContext` or
`BrowserContext` — station changes must not re-render the project browser
or the background effects layer. The per-second look-angle tick is local
state inside the lazy Orbital Ops components (`OrbitalOps/useOrbitalClock.ts`),
not context, so it never re-renders anything above them. Don't fold a future worker-handle domain (visual worker
clients, WASM control-plane handles) into any existing domain either — give
it its own.

`LoadoutContext` was split out of `BrowserContext` for the same reason:
`loadouts`/`activeLoadoutId`/CRUD were originally bolted onto
`BrowserContextValue`, so every keystroke in search (which changes
`BrowserContext`'s memoized value) re-rendered `LoadoutPanel` even though
it never reads filter/search/sort state, and applying a loadout re-rendered
every other `BrowserContext` consumer. `App.tsx` still owns the full
`useLoadouts()` API (`renameLoadout`, `applyLoadoutByName`,
`shareUrlForLoadout`, etc., used by the terminal's `loadout` command via
`lib/loadoutTerminal.ts` directly against `localStorage`, not through
context) — only the subset `LoadoutPanel` needs is exposed through
`LoadoutContextValue`.

#### When to split a domain

A domain is a re-render liability once it's wide (many unrelated fields)
*and* has at least one consumer that only reads a narrow slice of it. Three
splits are available, cheapest first:

1. **Pull out a narrow, independently-stable value.** `CatalogCountsContext`
   is the model case: `totalProjects`/`totalFavorites` are two numbers that
   almost never change, but `LoadoutPanel` and `CommandHeader` were reading
   them off `BrowserContext`/`BrowserContext`, which rebuilds on every
   search keystroke. Moving them into their own context — with their own
   `useMemo` in `useAppProviderValues.ts` — means those two components stop
   re-rendering on search entirely, with no restructuring elsewhere. Prefer
   this over the heavier options below whenever the narrow slice is small
   and clearly separable (a count, a flag, a ref).
2. **Split state from actions**, via `createDomainContext.withActions`
   (below) — worth it only when a domain has a real actions-only or
   state-only consumer. `BrowserContext`/`BrowserActionsContext` is the
   current example: `useVoiceCommand` only calls `setSearchQuery`,
   `SystemMap`/`SystemConstellation` only read `paginatedProjects`/
   `filteredProjects`, so both now subscribe to one narrow context instead
   of the whole domain. It's *not* worth doing for a domain where every
   consumer reads state and calls actions together in the same JSX (e.g.
   `MainContent` filtering by search while also wiring up drag handlers) —
   splitting there adds a second context to wire up for zero re-render
   reduction, which is why this domain was the only one that got the
   treatment; `Sidebar`'s badge-count fields (`favoriteCount`, `counts`)
   also stayed on `BrowserContext` rather than moving to
   `CatalogCountsContext`, because they're query/filter-scoped (recomputed
   from the current search) and `Sidebar` already re-subscribes to the rest
   of the hot state anyway.
3. **Split a grab-bag domain along its own sub-groupings.** The old flat
   `OverlayContext` (toasts, omni, context menu, quick-view modal, lockdown,
   idle, data mode, cheatsheet, warp) became four contexts —
   `OverlayToastContext`, `OverlayModalContext`,
   `OverlayContextMenuContext`, `OverlayChromeContext` — because
   `ProjectQuickView` (the single biggest consumer) only ever needed the
   modal fields, yet was invalidated by every toast and every context-menu
   click. `OverlayChromeContext` still bundles several small, infrequently
   -changing flags (omni/lockdown/idle/data-mode/cheatsheet/warp/click
   effects) rather than getting a context each — every current consumer
   needs two or more of them together, so a further split would add
   contexts without reducing any real re-render. Split it further only once
   profiling (or a new consumer's needs) shows one flag flipping often
   enough on its own to matter — same bar as the drag-id note below.

Fields that are legitimately hot together (e.g. `BrowserContext`'s
`draggedFavoriteId`/`dragOverFavoriteId`, which change together during a
drag) can stay in the same context even if a future consumer might want
just one — split them into their own slice only once profiling shows the
coupling actually causing jank, not preemptively.

Each context's value is built with `useMemo` in `hooks/useAppProviderValues.ts`
(called from `App.tsx`), and the callbacks that go into those values
(`changeTheme`, `toggleFavorite`, `handleProjectSelect`, drag handlers,
etc.) are wrapped in `useCallback` so the memoized objects don't change
identity on unrelated renders. The 1Hz system-stats ticker (`CommandHeader`)
is local `useState` inside `CommandHeader` itself — it never touches
App-level state, so it can't force a re-render anywhere else.

Consumers import the specific hook(s) they need, e.g.
`useSettingsContext()`, `useBrowserContext()`, `useBrowserActions()`; a
component that spans domains (e.g. `MainContent`, which reads browser
state, browser actions, display mode, and the quick-view modal state) calls
more than one. `AppProviders` (`app/context/AppProviders.tsx`) nests all
the domain providers around the tree.

`toggleFilter`/`handleTagClick`/`handlePageChange`
(`hooks/useProjectBrowser.ts`) and the terminal key/submit handlers
(`hooks/useTerminalController.ts`) are `useCallback`-stabilized. All the
provider values are assembled in `useAppProviderValues`, with complete
domain-specific dependency lists so unrelated context identities stay stable.

#### The `createDomainContext` factory

`context/createDomainContext.ts` builds each `[Context, useXContext]` pair
from one call:

```ts
export const [SettingsContext, useSettingsContext] = createDomainContext<SettingsContextValue>({
  hookName: 'useSettingsContext',  // used in the "must be used within its matching Provider" error
  displayName: 'SettingsContext',  // shown as the Context's name in React DevTools
});
```

`displayName` defaults to `hookName` if omitted, but every domain sets it
explicitly so DevTools reads `SettingsContext` rather than `Context.Provider`.

For a domain that needs the state/actions split (see above),
`createDomainContext.withActions<State, Actions>({ hookName, displayName })`
returns a four-tuple instead of two — `[StateContext, ActionsContext,
useDomainState, useDomainActions]` — and derives the actions context's
`hookName`/`displayName` by appending `Actions`:

```ts
export const [BrowserContext, BrowserActionsContext, useBrowserContext, useBrowserActions] =
  createDomainContext.withActions<BrowserContextValue, BrowserActionsContextValue>({
    hookName: 'useBrowserContext',
    displayName: 'BrowserContext',
  });
```

Adding a new domain (e.g. a future worker-handle context) means: add its
`*ContextValue` interface(s) to `contextTypes.ts`, add it to
`AppContextValues`, create `context/<Name>Context.ts` calling the factory
(`createDomainContext` or `.withActions`), add its provider(s) to
`AppProviders.tsx`, and add its `useDomainValue(...)` block(s) to
`useAppProviderValues.ts`. `GroundStationContext` is the reference example
for a brand-new stub domain — `hooks/useGroundStation.ts` owns the state,
`App.tsx` calls it once and threads the result through exactly like any
other domain hook. Don't add fields to an existing domain's `*ContextValue`
without a comment explaining why they belong there — the Loadout split
above, and the "When to split a domain" rules above it, are what widening
`BrowserContextValue`/`OverlayContextValue` without that discipline
eventually cost.

### Hooks (`src/hooks/`)

| Hook | Purpose |
|---|---|
| `useProjectBrowser` | Filtering, sorting, search-matching, and pagination math over the project list |
| `useTerminalController` | Parses and executes terminal commands (`filter`, `sort`, `view`, `theme`, `sound`, `crt`, `matrix`, `lockdown`, `open`, `fav`, `stats`, `clear`, `exit`, …), owns terminal history/input state |
| `useGlobalShortcuts` | Keyboard shortcuts: `/` and `Cmd/Ctrl+K` for search/Omni Palette, Escape to close whatever's open, arrow-key card navigation, the Konami code for God Mode, hold-`Alt` for Data Mode. The hook only owns the listeners; bindings are a `{ match, run }` table in `hooks/shortcuts/keymap.ts`, the Escape stack is `ESCAPE_LAYERS` (topmost first) in `hooks/shortcuts/escapeStack.ts` — a new overlay adds a row there, not another `if` |
| `useBackgroundEffects` | Owns the refs + rAF loop for the parallax starfield, grid spotlight, and cursor-trail canvas |
| `useBootSequence` | Boot log/scan-progress state machine, activity log, tactical click-ripple effects — the boot *screen* is bypassed by default (see below) but this hook still owns the activity log used elsewhere |
| `useVoiceCommand` | Web Speech API wrapper for voice-driven theme/search/layout/lockdown commands |
| `useCardMotion` | `true` only when card motion is opted into (explicit Full / Random roll) and reduced motion is off; gates the idle float, hover lift, sibling blur/dim and title scramble |
| `useAudioWaveform` | Shared canvas waveform-drawing loop used by both `AudioVisualizer` components (see below) |
| `useOrbitCore` | The SGP4 orbit core once loaded, else `null`; starts the one-off fetch only when `enabled` (pass `needsOrbitCore(projects)`). Lazy chunks only — the store references the `.wasm` |

### Terminal, Omni Palette, and Map View

- **Terminal** (`components/TerminalBar.tsx`, backtick to open): a command
  bar over `useTerminalController`. Type `help` for the full command list.
  `components/HoloTerminal/` is a second, floating "holo-terminal" panel
  variant with the same command engine plus a live audio waveform and
  system monitor. It is lazy-loaded and mounted from `App.tsx`; the `holo`
  terminal command and its Omni Palette item toggle it.
  Orbital commands (`orbital`, `station [list|locate|<preset>]`,
  `passes [id|title]`, `horizon`) live in `lib/commands/orbital.ts` as
  definitions only; their bodies (`lib/orbitalTerminal.ts`) are loaded with
  `import()` and print through `CommandContext.appendTerminalOutput` once
  they resolve, so the propagator never enters the entry chunk.
- **Omni Command Palette** (`components/OmniPalette.tsx`, `Cmd/Ctrl+K`): a
  fuzzy-searchable command menu for themes, layout mode, effects toggles,
  and filter/navigation actions — the fast path for anything the terminal
  can also do.
- **Neural Map view** (`components/SystemMap.tsx`, `view=map` / the map
  icon in the layout toggle): renders projects as a `react-force-graph-2d`
  graph, linking projects that share tags (Jaccard similarity), with
  click-to-open on nodes.
- **Constellation** (`view=constellation`): chooses a lazy WebGPU globe on a
  hardware adapter, otherwise the existing WebGL constellation or 2D map.
  The renderer buttons also allow an explicit selection. Lite and reduced
  motion go straight to the map without requesting the WebGPU chunks.
  Orbital projects use Earth-fixed propagation, station visibility, and
  footprint rings; other projects remain category stars. The orbit model is
  approximate, as in Orbital Ops. The globe renders on the page's shared
  WebGPU device (`lib/gpu/sharedGpu.ts`; see "One WebGPU device per thread").

### Boot Sequence

A full biometric-style boot screen (`components/BootScreen.tsx`) exists in
the code — animated boot logs, a hold-to-scan biometric gate — but is
**bypassed by default** so public visitors land directly in the project
grid. To exercise it locally, clear `sessionStorage.curator_booted` (or see
`scripts/bypass_boot.py` for the inverse: a Playwright script that sets it
so automated screenshots skip the boot screen).

### Key Components

#### app/App.tsx
Thin composition root only — see Context Architecture above. It retains only
composition-level state/callbacks, delegates persistence and feature behavior
to focused hooks, wires loadout bootstrap state, builds the seven context values
through `useAppProviderValues`, and renders the layout shell.

#### components/Card/
The project card was a single ~1200-line file; it's split by concern, each
file under ~250 LOC:

- `Card.tsx` — shell. Owns the shared hooks/state (tilt, hover-delay,
  image loading, favorite burst, search-highlight regex, complexity
  score) and switches to the right layout component based on the
  `layout`/`isDataMode` props.
- `CardGrid.tsx` / `CardGridFront.tsx` / `CardGridBack.tsx` / `CardGridEffects.tsx` — default 3D-tilt layout, split into the flip shell, front face, diagnostics back face, and the purely-decorative CSS-var-driven hover overlays.
- `CardMatrix.tsx`, `CardList.tsx`, `CardDataMode.tsx` — the other three layout variants.
- `useCardTilt.ts` — mouse-tracking rotation (max 15deg) gated behind `hover: hover` + `prefers-reduced-motion`.
- `useCardHover.ts` — hover state + 700ms-delayed "deep focus" state + probe latency readout when build-time health data exists.
- `useCardMedia.ts` — image load/error state + the scroll-triggered decrypt IntersectionObserver.
- `useFavoriteBurst.ts` / `CardFavoriteBurst.tsx` — the favorite-toggle particle animation.
- `CardMedia.tsx`, `CardTagList.tsx`, `CardTechBadges.tsx`, `ComplexityMeter.tsx`, `CardFavoriteButton.tsx`, `CardCopyLinkButton.tsx`, `CardOpenButton.tsx` — presentational pieces shared across layout variants (each takes a `variant` prop for per-layout styling differences).
- `highlightMatch.tsx`, `cardStyles.ts` — small shared helpers.
- `ProjectRequirementsBadge` / `ProjectBuildLinks` (`components/`, wrappers in `ProjectMetaBadges.tsx`) — the amber "⚠ Requires WebGPU" badge and the "Stable · Test build" links. Both are lazy and render nothing unless the project has `requires` / `testUrl`.

**3D grid-card gotcha.** Everything inside `CardGridFront`'s `preserve-3d` container paints *under* the full-cover `z-[5]` "View details" button, so a link or button placed there can't be clicked (the existing tag pills are affected too). Interactive controls must be direct children of the front face with a high `z-index` and `pointer-events-auto`, like the favorite/copy/flip buttons — `ProjectBuildLinks` is placed that way (`absolute bottom-1.5 left-10 z-30`).

Note: `isVisible` (from `useCardMedia`) is only ever driven to `true` while
the grid layout is mounted, because only `CardGrid` attaches the shared
`cardRef` to a DOM node for the `IntersectionObserver` to watch — this is
pre-existing behavior, not a bug.

#### Open link, pagination and accessibility notes
- **Open link.** Every card layout except data mode carries `CardOpenButton`, a real `<a target="_blank" rel="noopener noreferrer">` straight to `project.url` (records a `project_launch` with source `card`). It sits above the card's full-size "View details" overlay, so clicking the card body still opens the Quick View while `Open` goes to the app. Keep it a direct child of the content column (no `pointer-events-auto` wrapper) so its margin doesn't become a dead zone over the overlay.
- **One page.** `getItemsPerPage` returns `ALL_ON_ONE_PAGE` for `dense`, `grid`, `matrix` and `list` (map/constellation keep their cap of 100), so `Pagination` renders nothing for the card layouts. The pager component and `handlePageChange` are unchanged.
- **Skip link.** `App.tsx` renders `<a class="skip-link" href="#main-content">` first; `MainContent`'s `<main id="main-content" tabIndex={-1}>` is the target. It uses its own `.skip-link` rule (App.retro.css), not Tailwind's `sr-only focus:not-sr-only`, because the project's unlayered `.sr-only` would beat that utility and the link would never appear.
- **Diagnostics back face.** `CardGridBack` is a labelled `role="group"`; the raw JSON `<pre>` and the simulated ALLOCATION/CPU_LOAD/ENCRYPTION readout are `aria-hidden` (decorative, not real measurements). Only the real changelog line stays exposed.
- **Shortcut hints.** `lib/platform.ts#shortcutModifierLabel()` returns `⌘` on Apple platforms and `Ctrl` elsewhere (`SidebarSearch`, `ShortcutCheatsheet`). The handler already accepts either key.

#### Clocks
`components/Clock.tsx` is the single implementation behind both header
clocks: `precision="seconds"` (1Hz, labeled "SYS.TIME:") and
`precision="milliseconds"` (50ms, the unlabeled ticker at the far right).
The 50ms tick is intentional — a fast-ticking readout fits the dashboard's
"everything is always live" aesthetic — and only re-renders that one leaf
component, not the rest of the app.

#### Audio Visualizers
Two components draw a live waveform from `lib/SoundSystem.ts`'s analyser
data: `components/AudioVisualizer.tsx` (CommandHeader's compact themed
meter) and `components/HoloTerminal/AudioVisualizer.tsx` (the larger,
always-cyan panel inside the holo-terminal). They share their drawing loop
via `hooks/useAudioWaveform.ts` and only differ in canvas sizing/color.

#### Ambient visuals (`src/lib/visuals/`)

Every animated surface in the app falls into exactly one of these buckets.
An effect stays out of the `Engine`/`VisualBackend` system only when this
table gives a reason — "we haven't gotten to it yet" isn't one.

| Effect | Bucket | Why |
|---|---|---|
| `effects/Starfield.tsx` | `Engine` (`starfieldEngine`) | Canvas particle sim |
| `effects/ParticleNetwork.tsx` | `Engine` (`particleNetworkEngine`) | Canvas particle sim |
| `effects/MatrixRain.tsx` | `Engine` (`matrixRainEngine`) | Canvas particle sim |
| `effects/CursorTrail.tsx` | `Engine` (`cursorTrailEngine`) | Canvas particle sim |
| `effects/CustomCursor.tsx` | `Engine` (`cursorEngine`) | Ported off its own main-thread rAF loop onto the same backend protocol (dot/ring/crosshair/telemetry all drawn on canvas); only the DOM `mouseover`/`mouseout` hover-target lookup stays as a plain listener, forwarded into the engine via `Engine.setHover`/`VisualBackend.setHover` |
| `effects/RadarHUD.tsx` | DOM (documented exception) | One real element per project (favorite/complexity color, click-to-scroll) driven by catalog data, not a particle simulation — there's no simulation here for an `Engine` to share. Its one per-frame cost (the scroll-driven viewport box) already writes straight to refs instead of re-rendering |
| `effects/ConstellationOverlay.tsx` | DOM/SVG (documented exception) | Line endpoints are `getBoundingClientRect()` of real project cards — needs DOM layout access an `Engine` (bare `Canvas2D` context only) doesn't have. Too data-coupled to the live grid layout to become a standalone simulation. Recomputes on scroll/resize (rAF-throttled) instead of every animation frame |
| Ambient orbs / floating debris (`components/BackgroundElements.tsx`) | CSS | Pure `@keyframes`/`animate-*` utility classes, no JS driving them per-frame — nothing to port |
| `useBackgroundEffects.ts` (starfield parallax transform, grid spotlight mask) | Main-thread rAF, not an `Engine` | Writes CSS custom properties / transforms on existing DOM nodes (the grid divs, the `<Starfield>` wrapper's transform) in response to scroll/pointer — there's no canvas simulation underneath to move into `Engine`/`VisualBackend` |
| `components/SystemConstellation.tsx` | Three.js / WebGL, lazy chunk | Out of scope here — 3D is a separate backend track (#285), not a 2D `Canvas2D` engine |

`effects/Starfield.tsx`, `effects/ParticleNetwork.tsx`, `effects/MatrixRain.tsx`,
`effects/CursorTrail.tsx`, and `effects/CustomCursor.tsx` are thin `<canvas>`
wrappers around one shared system rather than five independent rAF loops:

| Layer | Responsibility |
|---|---|
| `lib/visuals/engines/*Engine.ts` | Pure simulation + draw step per effect (`starfieldEngine`, `particleNetworkEngine`, `matrixRainEngine`, `cursorTrailEngine`, `cursorEngine`), framework- and canvas-implementation-free — each works against any object satisfying `engines/types.ts`'s `Canvas2D` (a structural subset both `CanvasRenderingContext2D` and `OffscreenCanvasRenderingContext2D` already implement) |
| `lib/visuals/types.ts` | `VisualBackend` — the `init/resize/setTheme/setPointer/setDensity/setHover/setRunning/tick/dispose` protocol every backend implements |
| `lib/visuals/backends/MainThreadCanvasBackend.ts` | Runs an engine directly against a normal `<canvas>`, ticked by the host's own rAF |
| `lib/visuals/backends/OffscreenWorkerBackend.ts` + `VisualWorkerClient.ts` | Transfers the canvas to one shared `visualWorker` (via `transferControlToOffscreen`) and proxies every call over `postMessage`; one `Worker` backs every layer on the page, not one per effect. Mirrors the engine the worker reports onto the canvas as `data-visual-engine` (`wasm` / `js`; `main` for `MainThreadCanvasBackend`) |
| `lib/visuals/backends/WasmWorkerBackend.ts` | Same as `OffscreenWorkerBackend`, but asks the worker to drive the layer with the C++ visual core (`engine: 'wasm'` in the init payload, `setEngine` on reuse) |
| `lib/visuals/backends/WebGpuWorkerBackend.ts` | The same again with `engine: 'webgpu'`: the worker drives the layer with the WGSL engines on its own device |
| `lib/visuals/worker/visualWorkerRuntime.ts` | The worker-side protocol handler — owns every layer's engine + canvas and runs one shared frame loop for all of them. Each request walks a chain (`'webgpu'` -> `'wasm'` -> `'js'`), loading each core (GPU device, WASM module) at most once, skipping a tier that fails to load or doesn't implement the effect, and moving live layers down when a tier dies later (GPU device lost or error, an engine throwing in `tick`). Also keeps frame statistics (`takeStats()`, read by the browser bench). Decoupled from `self`/`postMessage` so it's testable under Node (`scripts/test-visual-worker-protocol.mjs`, with a fake worker/canvas) |
| `lib/visuals/worker/layerEngine.ts` | The `Engine` each worker layer actually holds: records the latest size/theme/density/pointer/hover and delegates to a swappable inner engine, so JS <-> WASM <-> WebGPU swaps (core loaded, core failed, device lost, Full mode toggled) re-init from that state without re-transferring the canvas |
| `lib/visuals/gpu/` | The WebGPU tier, loaded only inside the worker: `loadGpuCore.ts` (the worker's adapter + device, shared by every GPU layer; rejects software adapters; reports loss), `gpuSurface.ts` (per-layer WebGPU canvas + blit, shared pipeline cache), `particleNetworkGpuEngine.ts`, `starfieldGpuEngine.ts`, `shaders.ts` (WGSL). `gpuEffects.ts` is the host-safe list of effects it implements |
| `lib/visuals/wasm/` | The WASM adapter, loaded only inside the worker: `visualCoreAbi.ts` (mirror of `visual_core.h`), `loadVisualCore.ts` (fetch/instantiate, streaming with an ArrayBuffer fallback, ABI check), `WasmEngine.ts` (`Engine` over one C++ instance), `drawList.ts` (replays the core's draw list onto `Canvas2D`), and the prebuilt `visual-core.wasm` |
| `packages/visual-core/` | C++ ports of `particleNetworkEngine`, `starfieldEngine`, `matrixRainEngine`: simulation only. Each tick writes a flat draw list (opcode + float/RGBA words, layouts in `include/visual_core.h`) into linear memory; no canvas, DOM, or JS imports beyond Emscripten's memory-growth hook |
| `lib/visuals/ambientSignals.ts` | One shared pointer (`mousemove`/`mouseout`) + theme-accent (`getComputedStyle` on `data-theme` change) reader for every layer, instead of each effect running its own listener |
| `hooks/useVisualLayer.ts` | The React hook every `effects/*` component calls: picks (via `backends/createVisualBackend.ts`) `WebGpuWorkerBackend` when the caller passes `preferGpu` and the GPU engines implement the effect, `WasmWorkerBackend` when it passes `preferWasm` and the core implements the effect, `OffscreenWorkerBackend` when `lib/visuals/support.ts`'s `supportsOffscreenCanvas()` passes, else falls back to `MainThreadCanvasBackend`; wires resize/pointer/theme/density updates and the rAF (`useAnimationLoop`) or visibility-gate (`hooks/useVisibilityGate.ts`) loop appropriately. Returns a `{ setHover }` handle for the one effect (the cursor) that needs a signal beyond resize/pointer/theme/density |

**Fallback chain**, per layer, most capable first: **WebGPU worker**
(`WebGpuWorkerBackend`, Full mode with the opt-in, see below; particle
network and starfield; drops to WASM inside the worker if it gets no
hardware device or loses it) → **WASM worker**
(`WasmWorkerBackend`, Full mode only, for the effects the C++ core
implements) → **JS worker** (`OffscreenWorkerBackend`, when
`supportsOffscreenCanvas()` passes; also what a WASM layer drops to, inside
the same worker, if the core fails to fetch, compile, or pass the ABI check)
→ **main-thread canvas** (`MainThreadCanvasBackend`, ticked by the host's own
rAF; WASM never runs on the main thread) → **CSS/off**
(`prefers-reduced-motion` or `performanceMode === 'lite'`, below). The WASM
tier is a drop-in because every 2D effect either implements `Engine` or is a
documented CSS/DOM exception (see the table above) — that's why
`CustomCursor` was ported rather than left as a one-off rAF loop.

**WASM visual core.** `BackgroundElements` passes `preferWasm` as
`effectiveMode === 'full'`, so only Full mode ever requests the core;
balanced, random and lite keep the JS engines and never fetch the `.wasm`
(the e2e smoke suite checks both). The core implements particle network,
starfield and matrix rain; the cursor and cursor trail have no port (no
simulation worth moving) and stay on JS in the same worker. Rendering stays
in the browser's canvas: the C++ side only simulates and writes a draw list,
and `drawList.ts` replays it with each primitive's alpha applied through
`globalAlpha` over an opaque `rgb(...)` style, so a frame parses a colour
string about once per effect instead of once per particle link. Measured
with `npm run bench:visual-core` (no-op canvas, so simulation + draw-call
overhead only): the particle network is ~7-9x cheaper per tick on WASM,
while the starfield and matrix rain, which barely compute anything, are a
wash (about 1 µs per tick slower). The adapter's ABI constants are
hand-mirrored from `visual_core.h`; `scripts/test-visual-core-wasm.mjs`
parses the header and fails on drift, so bump `VC_ABI_VERSION` on any
incompatible change. `SIMD` (`-msimd128`) is not enabled — add it only with
a measured win.

**WebGPU engines (opt-in).** The particle network and starfield also have
WGSL implementations (`lib/visuals/gpu/`). The particle network runs a
compute pass (move + bounce) and three instanced draws (links over every
particle pair, culled in the vertex shader past the link distance; pointer
links; particles); the starfield is two instanced draws, its twinkle a
function of time in the vertex shader. Seeding, counts, distances and alphas
are imported from the JS engines, so a seeded frame matches the JS one (total
alpha within ~1% for the particle network, ~6% for the starfield, measured on
SwiftShader). Each GPU layer renders into its own WebGPU `OffscreenCanvas` and
blits it onto the layer's 2D canvas once per frame: a canvas can't hold both
contexts, and keeping the layer 2D is what lets the worker swap engines
(device lost, Full mode toggled, opt-out) exactly as it does between WASM and
JS. That copy is the tier's main extra cost.

It is **off by default** and stays that way until it is measured: Full mode
uses it only with `localStorage.curator_visual_engine = 'webgpu'` (the
ceiling, `lib/visuals/engineCeiling.ts`; `'js'` pins Full mode to the JS
engines for comparisons), and only when the page's shared adapter probe finds
a hardware adapter (`hooks/useAmbientGpu.ts`). The layers start on WASM and
swap once the probe answers. Software (fallback) adapters are refused on the
page and in the worker. The layers already run off the main thread, so the
win to look for is a lower, steadier *worker* frame interval and less CPU,
not main-thread time. `npm run bench:visual-core`'s WebGPU column is only the
CPU side of encoding a frame against a no-op device (~2-3 µs, vs ~9-30 µs of
WASM simulation); `npm run bench:visual-gpu -- --headed` measures real frame
intervals per tier in the browser and says so when WebGPU didn't actually run.
Flip `DEFAULT_VISUAL_ENGINE_CEILING` to `'webgpu'` only once that shows a
win on mid-range hardware.

**One WebGPU device per thread.** A `GPUDevice` can't be posted to a worker,
so the minimum is one per thread, and that is what exists: the visuals worker
holds one for every ambient layer (`loadGpuCore`), and the page holds one
(`lib/gpu/sharedGpu.ts`: one memoized adapter request, one device per
adapter, re-requested after a loss) that the constellation globe passes to
`WebGPURenderer({ device })`, which never destroys a device it was given, so
leaving and re-entering the globe reuses it. `probeGpu()` and the ambient
opt-in share the same adapter request.

**`prefers-reduced-motion` never spawns the worker** — `useVisualLayer` skips
creating a backend at all when reduced motion is active, so there's nothing to
isolate for an effect that won't animate. `performanceMode === 'lite'` never
reaches this code either: its flags are all `false`, so no `effects/*`
component mounts.

The worker entry (`lib/visuals/worker/visualWorker.ts`) is loaded via
`new Worker(new URL('./worker/visualWorker.ts', import.meta.url), { type: 'module' })`,
which Vite (`worker: { format: 'es' }` in `vite.config.ts`) emits as its own
chunk (`visualWorker-*.js`) outside the `modulePreload` graph — it never counts
against the initial JS budget (see `scripts/check-bundle-budget.mjs`'s "Lazy /
on-demand chunks" output). It imports only this project's own engines/runtime
— no `three`, no other `node_modules` dependency.

`scripts/test-visual-worker-protocol.mjs` covers the worker *protocol*
(init, transfer, density, idle ticks) against a fake engine that just
records calls. `scripts/test-visual-engines.mjs` covers the *math* inside
each real engine — star count vs. density, particle boundary bounce, matrix
glyph step + 30fps throttle, cursor-trail decay + particle cap — so a
"simplification" that quietly changes wrap/decay/step behavior fails a test
even though the protocol still shakes out fine.
`scripts/test-visual-gpu.mjs` runs the WebGPU engines' CPU side against a
recording fake device (`scripts/lib/fakeGpu.mjs`): buffer layouts, seeding vs.
the JS engines, dispatch/draw counts, God Mode reallocation, the blit, device
loss, the loader's adapter checks, and the page's shared adapter/device.
Shader compilation and pixels need a real GPU (or SwiftShader:
`npm run bench:visual-gpu -- --swiftshader` checks the wiring, not speed).
`scripts/test-visual-core-wasm.mjs` runs the committed `visual-core.wasm`
(no Emscripten needed) through the real adapter: ABI drift against
`visual_core.h` and the CMake export list, particle links vs. an O(n²) brute
force, counts/alpha/radius ranges and throttle timing matched against the JS
engines, memory growth, and the loader's MIME/HTTP/ABI failure paths. All
four run under `npm run test:unit`.

### Data Model

Project records live in `src/data/projects.json` (editable without touching
TypeScript). **The schema is the single definition of what a project is**:
`src/data/project.schema.json` (JSON Schema 2020-12). Everything else derives
from it:

| Output | How |
|---|---|
| `src/data/project.types.ts` (`Project`, `Category`, `ProjectStatus`, `Capability`, …; `src/types.ts` re-exports them) | Emitted by `vite-plugins/catalog/generateTypes.ts`. It is **committed** (CI runs `typecheck` before `build`) and carries an `@generated` header — never hand-edit it, run `npm run gen:schema`. `vite-plugins/projectSchema.ts` rewrites it in dev when the schema changes; the build and `npm run validate:projects` fail if it is stale |
| Validation of `projects.json` | Ajv (a **devDependency, build-time only — nothing of it ships**) in `vite-plugins/catalog/validate.ts`, run by `projectSchema()` on every build and dev start (a failing catalog fails the build; in dev it raises the Vite error overlay) and by `npm run validate:projects` in CI. Errors are rewritten into plain sentences naming the project |
| Share pages, sitemap, no-JS catalog | See "SEO and share pages" |

The runtime does **no** validation: `projectData.ts` is `projectsJson as Project[]`,
which is safe because the build refuses to emit a catalog that failed the schema.
Dropping the old runtime validator (`validateProjects.ts`) freed ~1.1 KB of the
entry bundle.

**Where a rule goes.** *Shape* (types, required fields, enums, patterns, array
bounds) belongs in the schema. Anything that needs **other records, files on
disk, policy or physics** goes in `vite-plugins/catalog/rules.ts`: tags ⊆
`CATEGORIES` (`src/constants.ts`, the single runtime and validation source),
the embed-URL allowlist, `testUrl !== url`, unique ids / ranks / slugs,
`relatedIds` that resolve and don't point at themselves, orbit ranges
(`src/lib/validateOrbit.ts`, shared with the lazy Orbital Ops chunk), and — with
`publicDir` set — that every referenced image/OG/gallery/video file exists and
a clip fits `MAX_VIDEO_BYTES` (3 MiB). The type emitter understands only the
keywords the schema uses and **throws on anything else**, and requires
`additionalProperties: false` on every object, so a misspelt field is an error
rather than silently ignored; add emitter support before using a new keyword.
Each project declares exactly one explicit `category`; categories are never
inferred from tags, which only drive the sidebar's tag sub-filters.

Lazy consumers still tolerate a bad value (`lib/orbitalOps.ts` skips a failing
orbit; the requirements badge falls back to the raw capability name), but the
build is now the gate — don't bypass `projectSchema()`.

**`slug`** (optional, `^[a-z0-9]+(-[a-z0-9]+)*$`) names the project's share page
`/p/<slug>/`. Without it the slug is the title slugified (`vite-plugins/catalog/slug.ts`).
Slugs must be unique. **Pin `slug` before renaming a project** — the slug is a
published URL, and a title change would silently move it.

**`gallery`** (1–12 `{ image, alt, caption? }`, `image` a `/name.png` source
slug handled by `optimize-images` like the main screenshot) and **`video`**
(`{ src: '/videos/<name>.webm', poster?, label }`, a muted looping clip ≤ 3 MiB,
files in `public/videos/`) are shown only in Quick View (see "Quick View media").
Both are optional and none of the current entries use them yet.

**Status** is the catalog lifecycle, separate from reachability: `live` (stable),
`beta` (public, still changing), `test-only` (exists only as a test build),
`wip`, `archived`. Non-`live` statuses show on the card without a hover; `live`
is the unremarkable default. Pick the real one — a catalog of all-`live` hides
which projects are experimental.

**`requires`** lists browser features a project needs (`webgpu`, `webaudio`,
`midi`, `wasm`, `webcam`; keys in `CAPABILITY_LABELS`, `lib/capabilities.ts`).
Cards, the featured shelf and the list/matrix/compact rows show an amber
"⚠ Requires WebGPU" badge **only when the visitor's browser lacks it**; Quick
View always lists every requirement with ✓/⚠. Detection is a module-level
snapshot (`detectCapabilities`), not context. WebGPU is checked twice: API
presence synchronously, then — only when a rendered project requires it — a
one-time `requestAdapter()` probe, because browsers (including headless
Chromium) expose `navigator.gpu` yet hand back no adapter.

**`testUrl`** (optional http(s) URL, different from `url`) is a separate test
build: cards show "Stable · Test build" links (`ProjectBuildLinks`) and Quick
View adds a "Test Build" action next to "Open Stable". Shown on the grid and
compact cards and in Quick View only — list/matrix rows are too dense.

Quick View resolves `relatedIds` into in-hub navigation, exposes `repo` as a
secure external source link, and renders `changelog` in a native accessible
disclosure. The modal is lazy-loaded on first open.

**Quick View media** (`components/ProjectQuickView/ProjectQuickViewGallery.tsx`,
`ProjectQuickViewVideo.tsx`; both render nothing without the field, and both
ship inside the lazy `ProjectQuickView` chunk, not the entry):
- The gallery is a labelled, keyboard-focusable scroll strip of `loading="lazy"` images (`ProjectImage`, `modal` profile → AVIF/WebP).
- The clip has **no `src` until it is allowed to play**, `preload="none"`, `muted loop playsInline`, and shows a poster (`video.poster`, else the project's modal image) meanwhile. It autoplays only when ≥ 50% of the frame is visible (`useVisibilityGate`'s `threshold` argument — the default of "any pixel" downloaded the clip for a 16% sliver) and **never autoplays** under `prefers-reduced-motion` or Save-Data; there the poster stays and the visible Play button starts it on request. A pause/play button is always present, a user pause is respected when scrolling back, and closing Quick View aborts the download. The `.webm` is never precached by the service worker.
- `public/videos/` is excluded from `optimize-images`'s 6 MB `public/` cap (clips are budgeted per file by `rules.ts` instead).

```typescript
// src/data/project.types.ts is GENERATED from project.schema.json — the block below is only an
// illustration of the shape; don't copy it, read the schema.
export type ProjectStatus = 'live' | 'beta' | 'test-only' | 'archived' | 'wip';
export type Capability = 'webgpu' | 'webaudio' | 'midi' | 'wasm' | 'webcam';

export interface Project {
  id: number;
  title: string;
  description: string;
  category: Category;  // Explicit: Games | Music & Audio | Visual/Shaders | Tools | Maps/Exploration | External
  url: string;
  image: string;       // Path to screenshot slug in public/ (see projectImages.ts)
  icon: string;        // Emoji
  tags: string[];      // Must ⊆ CATEGORIES tags
  tech: string[];      // Tech-stack badges
  featured: boolean;
  year: number;
  status: ProjectStatus;
  repo: string | null;
  embedUrl: string | null;
  accent: string | null;   // Per-project neon (#RRGGBB) for future theming
  relatedIds: number[];    // Other project ids in this hub
  changelog: string | null;
  healthOverride?: 'live' | 'degraded' | 'unknown' | null; // optional manual reachability override
  requires?: Capability[];       // browser features needed; cards warn when one is missing (CI-validated)
  testUrl?: string | null;       // optional separate test build; "Stable · Test build" links (CI-validated)
  orbit?: { tle?: string; elements?: ProjectOrbitElements } | null; // exactly one of tle/elements; see Orbital Ops
  slug?: string;                 // share-page URL segment /p/<slug>/; defaults to slugified title
  gallery?: { image: string; alt: string; caption?: string }[]; // Quick View screenshots
  video?: { src: string; poster?: string | null; label: string }; // Quick View webm loop
}
```

### SEO, share pages and no-JS fallback

`index.html` carries the descriptive `<title>`, description, canonical, Open Graph and Twitter tags for the hub itself (static, edit them there; its social image is still the 512px PWA icon). `public/robots.txt` is static.

**Per-project share pages.** `vite-plugins/projectPages.ts` emits `dist/p/<slug>/index.html` for every project (and serves the same in `npm run dev`). Each is a self-contained static document — **no JS**, inline CSS, `<meta charset="utf-8">` — with a canonical URL, Open Graph and Twitter tags, a 1200×630 preview image, an Open / Test build / Source action row, a facts list, links to related projects' pages, and a "View in the Command Center" link to `/?q=<title>`. `archived` projects get `noindex`. A project without a screenshot (`image: null`) falls back to the `summary` card with the PWA icon. The renderer is `vite-plugins/catalog/pageHtml.ts` (pure, covered by `scripts/test-project-pages.mjs`); it costs nothing against the JS budget.

**Share images.** `optimize-images` writes `public/images/og/<image-slug>.jpg` (1200×630, cover crop, mozjpeg; named after the screenshot file, not the project slug) for every source a project uses as its main `image` — gallery-only sources get none. They are committed like the rest of `public/images/`. `rules.ts` fails the build when one is missing.

**`sitemap.xml` is generated** (`public/sitemap.xml` was removed): `/`, then every non-archived project page in rank order, with `<lastmod>` only where the changelog starts with a full `YYYY-MM-DD`.

**Service worker.** `/p/` is in `navigateFallbackDenylist` and `globIgnores`, and `images/og/**` is kept out of the precache, so a share-page navigation is answered from the network instead of the SPA shell (e2e covers this). `includeAssets` lists `images/projects/**` and `images/brand/**` explicitly — a broad `images/**` glob becomes `additionalManifestEntries`, which **bypasses `globIgnores`** and would precache the OG images. This assumes nothing else is deployed under `https://go.1ink.us/p/`.

**Not wired yet:** the hub UI's "Copy link" still copies `project.url`; the share pages are linked from the sitemap, the `<noscript>` catalog and each other, not from the SPA (computing slugs at runtime would add to the entry bundle).

The `<noscript>` catalog of apps is generated from `projects.json` by `vite-plugins/noscriptCatalog.ts` (dev and build) and links each app to its share page, so crawlers and no-JS visitors see the apps with no catalog edits needed. It only touches `index.html`, so it costs nothing against the JS bundle budget.

### Catalog reachability (build-time health)

Reachability is **not** measured in the browser (zero impact on TTI). CI /
local `npm run check:health` probes each `project.url` and writes
`src/data/projectHealth.json`, which is bundled at build time. The file
committed to the repo is only a **seed** for local dev and PR builds (it carries
`source: "local"` and no deploy dates); the build that ships is produced right
after a fresh probe by the scheduled/push deploy job (see "CI"), so don't hand-
edit it or commit a refresh from a machine that can't reach every project.

| Health | Meaning |
|--------|---------|
| `LIVE` | Probe returned HTTP 2xx/3xx |
| `DEGRADED` | HTTP 4xx/5xx |
| `UNKNOWN` | Probe failed or no snapshot yet |

Optional per-project `healthOverride` in `projects.json` wins over probe
data (useful for staging URLs or manual incident flags); it does not hide the
project's deploy date.

**Deploy dates.** The probe also records the page's `Last-Modified` header as a
`YYYY-MM-DD` `lastModified` per project — the closest thing to a real deploy date
the static hub can see (it is the project's entry document, so it can understate
a deploy that didn't touch it). Only healthy responses count; epoch-0 and future
dates are rejected, and hosts that send no header (e.g. dynamic sites) simply
have none. The **Recently Updated** shelf (dense layout, `deriveRecentUpdates`)
orders by that date, falling back to the changelog's own date when there is none,
and lists projects with a deploy date but no changelog as "Deployed". The
Patch Feed panel (`deriveTransmissions`) stays on changelog dates. Card tooltips
show when the reachability was last checked.

**Privacy:** probes run server-side in CI or on a developer machine only.
The static site displays precomputed results — no user tracking, no runtime
fetch from visitor browsers, no third-party analytics.

Command header **NET** shows `live/total` reachable nodes; cards show a
connectivity badge (`ProjectConnectivityBadge`) separate from catalog
lifecycle status (`ProjectStatusBadge`: beta/test-only/wip/archived).

```bash
npm run check:health          # refresh projectHealth.json
npm run check:health -- --strict  # exit 1 if any node degraded/unknown
```

---

### Ground station / orbital visibility (`src/ground/`)

A dependency-free, framework-free TypeScript module for "what can I see from
here". It is pure computation — no React, no three.js — so it can run in a
worker, in tests, or inline in a render loop.

| File | Responsibility |
|------|----------------|
| `ellipsoid.ts` | The eager core: WGS84 constants, `Vec3`/`Geodetic`, geodetic -> ECEF, zenith vector (re-exported by `geodesy.ts`) |
| `geodesy.ts` | GMST, ECI <-> ECEF, ECEF -> geodetic, topocentric look angles (+ re-exports `ellipsoid.ts`) |
| `GroundStation.ts` | Station model, preset cities, validation, opt-in geolocation, `stationFrame()` precompute |
| `propagator.ts` | `SatellitePropagator` interface + built-in Keplerian/J2 propagator |
| `tle.ts` | TLE parsing (single set and catalog blobs) -> elements -> propagator |
| `visibility.ts` | Per-satellite horizon test and whole-constellation evaluation |
| `footprint.ts` | Coverage spherical cap, boundary ring as lat/lon or unit vectors |
| `passes.ts` | AOS / culmination / LOS prediction with max elevation |

**Hot path.** `stationFrame()` precomputes the station's ECEF position and
zenith unit vector once. The per-frame test is then `isAboveHorizon()`: three
subtracts, a dot product, one square root, one compare — cheap enough to fold
into an existing per-satellite loop without a second pass over the data.

**Propagators.** Everything downstream of `SatellitePropagator` is
model-agnostic. Two implementations exist: the built-in Keplerian+J2 model
(`propagator.ts`, `propagatorFromTle()`), fine for footprints and for
shortlisting passes but *not* SGP4; and real SGP4/SDP4 from the WASM orbit
core (`packages/orbit-core`, adapter in `lib/orbitCore/`), which reproduces the
Vallado et al. verification output and is what TLE orbits use in Orbital Ops
(see below). The pass search refines crossings by bisection to sub-second
precision, so prediction accuracy is bounded by the propagator, not by the
search. A propagator may also implement the optional batch
`propagateMany(fromMs, stepMs, count)`; call `sampleStates()`, which falls back
to `propagate()` (the SGP4 adapter crosses into WASM once per batch). SGP4
output is TEME; `eciToEcef` with the IAU-82 `gmst()` is the matching rotation
(polar motion ignored).

**Geolocation is strictly opt-in.** `requestGeolocationStation()` is the only
code that touches `navigator.geolocation`, it is never called at import time,
and it rejects rather than falling back to a default location so a refused
permission leaves the current station untouched.

```bash
npm run test:unit   # includes test-ground-station.mjs, test-orbital-ops.mjs, test-orbit-core-wasm.mjs
```

**Why `ellipsoid.ts` is separate.** `useGroundStation` builds the default
station frame at startup, so `GroundStation.ts` is in the entry chunk. Rollup
assigns a whole module to one chunk, so any module shared by the entry and a
lazy chunk ships *every* export the lazy side uses in the entry. Keeping the
eager essentials in `ellipsoid.ts` (imported by `GroundStation.ts`) and the
look-angle/ECI math in `geodesy.ts` (only reached from lazy chunks) keeps
that math off the critical path. Check `npm run build`'s budget output after
touching imports here.

### Orbital Ops (the ground-station UI)

The hub treated as a ground station for its own constellation: a catalog
project may carry an optional `orbit` (`{ tle }` — two lines, optionally
preceded by a name — or `{ elements }` in JSON-friendly degrees with an ISO
`epoch` and exactly one of `meanMotionRevPerDay`/`semiMajorAxisKm`). Projects
without one stay plain graph/constellation nodes. A few featured projects
carry demo orbits (fictional; the TLE uses an 99xxx catalog number).

| Piece | Role |
|-------|------|
| `lib/validateOrbit.ts` | Orbit payload validation (ranges, perigee > 100 km, TLE length/checksum/catalog-number) |
| `lib/orbitalOps.ts` | Pure glue: projects -> propagators (`projectsToTracks(projects, core?)`), merged pass table, look-angle rows, footprint ring, ground track, model-aware time formatting and footnotes (`formatPassClock`/`formatPassCountdown`/`modelNote`), terminal reports |
| `lib/orbitCore/` | SGP4 orbit-core adapter: `orbitCoreAbi.ts` (mirror of `orbit_core.h`), `loadOrbitCore.ts` (fetch/instantiate, ABI check, per-TLE memoized satellites, `SatellitePropagator` wrapper), `orbitCoreStore.ts` (load once per page; `null` on failure), the prebuilt `orbit-core.wasm` |
| `components/OrbitalOps/tracks.ts` | `useOrbitalTracks()`: catalog tracks, Keplerian at once, re-rendered once onto SGP4 when the core loads |
| `lib/orbitalTerminal.ts` | Lazy bodies of `station` / `passes` / `horizon` |
| `hooks/useGroundStation.ts` + `GroundStationContext` | Active station (defaults to the first preset), frame, geolocation status |
| `components/OrbitalOps/OrbitalOpsPanel.tsx` | Dialog: station picker, look angles, polar sky plot, footprint/ground-track map, 24h pass table |
| `components/OrbitalOps/ConstellationOrbitalOverlay.tsx` | `hud` over the 3D constellation; `table` under the 2D fallback |

- **Precision follows the model.** TLE orbits run on SGP4 once the orbit core
  has loaded (`orbitToPropagator()` / `projectsToTracks()` take the core;
  every `OrbitalTrack` and `PassRow` carries `model: 'sgp4' | 'keplerian'`).
  SGP4 times are shown to the nearest minute with no `≈`; Keplerian ones
  (`elements` orbits — not TLE mean elements, so never fed to SGP4 — and TLEs
  until the core arrives or if it can't load) stay rounded to 5 minutes with
  `≈`. The footnote comes from `modelNote(tracks, now)`: `MODEL_DISCLAIMER`,
  `SGP4_NOTE` plus the oldest TLE's age (SGP4 is exact to the reference, so
  the remaining error is the TLE's own and grows with its age), or
  `MIXED_MODEL_NOTE`. The terminal commands wait up to 4 s for the core, then
  answer with Keplerian.
- **Lite mode / no WebGL** render the station picker and pass table only (plain
  DOM, no SVG plots, 30 s clock tick); the constellation's 2D fallback shows
  the pass table under the map rather than nothing.
- **Geolocation** is only requested from the panel's "Use my location" button
  or `station locate`; a refusal resolves `null` and leaves the station as is.

---

## TypeScript Migration

The stack is TypeScript + React 19 + Vite 7. Migration ran gradually,
file-by-file, rather than in one pass; `tsconfig.json`'s `allowJs: true` +
`checkJs: false` existed to let `.ts`/`.tsx` and `.js`/`.jsx` coexist while it
was in progress.

**Current state**: migration complete, and the tooling has caught up with
it. Every file under `src/` is `.ts`/`.tsx` (zero `.js`/`.jsx` anywhere in
the repo, including tooling config). `tsconfig.json` no longer sets
`allowJs`/`checkJs` — both default to `false`, which is now accurate since
there's no JS left for them to allow. `strict: true` plus
`noUncheckedIndexedAccess: true` apply across the whole tree, and
`tsconfig.json` declares a `"@/*": ["./src/*"]` path alias mirrored by
`resolve.alias` in `vite.config.ts` (new code may use it, but the existing
relative-import style is not being churned to adopt it). `vite.config.ts`,
`eslint.config.ts`, `playwright.config.ts`, `tailwind.config.ts`,
`postcss.config.ts`, and `e2e/*.spec.ts` are all TypeScript too, so `tsc`
covers the toolchain, not just `src/`. `eslint.config.ts` has a single
`**/*.{ts,tsx}` block (see "Linting TypeScript" below) so every file is
both type-checked and linted. `app/context/contextTypes.ts`, the generic
context factory, the thirteen domain contexts, `AppProviders.tsx`, and
`useAppProviderValues.ts` enforce the provider contracts. `src/constants.ts`
is the only category/tag constants module used by validation and runtime UI.

**Conventions for new files**:
- Write new files in TypeScript (`.ts`/`.tsx`)
- Reuse the shared types in `src/types.ts` (`Project`, `Category`,
  `DisplayMode`, `ThemeId`, `SortOption`, `FilterTarget`) instead of
  re-declaring equivalent unions locally
- Prefer `interface` for object shapes that might be extended (e.g.
  props), `type` for unions/aliases
- Don't add `any` to route around a type error — use a narrower type plus
  a `// TODO` comment explaining what's missing
- `noUncheckedIndexedAccess` is on: an array/record index access is
  `T | undefined`. Prefer a bounds-checked guard (`if (item) …`) or
  destructuring into a local before repeated use; a non-null assertion
  (`arr[i]!`) is fine only where the surrounding loop/guard already proves
  the index is in range (e.g. `for (let i = 0; i < arr.length; i++)`)

**Linting TypeScript**: `eslint.config.ts` has a `**/*.{ts,tsx}` block using
`typescript-eslint`'s (non type-aware) `recommended` config;
`npm run typecheck` (`tsc --noEmit`) already covers type errors for this
surface, so linting doesn't need to enable the `project` service.
`typescript-eslint` doesn't yet support
TypeScript 7's native compiler API (see
[the TS 7 side-by-side note](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0)
and [typescript-eslint#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940)),
so `package.json` aliases `typescript` itself to the API-compatible
`@typescript/typescript6` package (consumed by `require('typescript')`,
i.e. `typescript-eslint`) and adds `@typescript/native` as `npm:typescript@^7.0.2`
for the real native compiler, whose `tsc` binary is what `npm run typecheck`
actually runs (`@typescript/typescript6` only ships a `tsc6` binary, so
there's no collision). This split is a known, deliberate constraint, not an
oversight — **drop it** (point `typescript` straight at
`npm:typescript@^7`, delete the `@typescript/native` alias) once
`typescript-eslint` supports TS 7's native API; tracked upstream at
[typescript-eslint#10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940).

## UX/UI Philosophy

### Core Principles

1. **Discovery**: Users need help finding things
   - Search with keyboard shortcuts, Omni Palette, terminal commands
   - Hierarchical filtering (Categories → Tags)
   - Real-time result counts

2. **Aliveness**: Dashboard should breathe
   - Pulsing glows on active filters
   - Mouse-reactive cards and background
   - Animated starfield, blobs, and (optionally) Matrix rain

3. **Depth**: Create sense of space
   - Layering: Background → Grid → Cards → Overlays
   - 3D perspective on cards
   - Parallax movement on scroll

### Visual Effects Patterns

#### 3D Card Effects
- **Preserving 3D Context**: Parent cannot use `overflow: hidden`
- **Solution**: Apply rounding to child elements instead
- **"Window" Pivot**: Card rotates to face cursor (positive rotation)
- **Parallax Depth**: Small `translateZ` values (30-50px) create significant depth

#### Hover States
- **Weighty Feel**: 700ms delay on image zooms feels deliberate
- **Spotlight Effect**: CSS radial gradient follows mouse position
- **Neon Border**: Animated border glow using mask-image

#### Grid Patterns
- **Base Grid**: Low opacity with radial fade mask
- **Spotlight Grid**: Revealed by mouse position, cyan color

---

## Security Considerations

1. **External Links**: All project links use `target="_blank"` with `rel="noopener noreferrer"`
2. **No User Input**: Search is local-only, no server-side processing
3. **Static Site**: No backend API, all data bundled at build time

---

## Common Development Tasks

### Adding a New Project

1. Add an entry to `src/data/projects.json` (copy an existing object as a template):
   ```json
   {
     "id": 17,
     "title": "New Project",
     "description": "Description here",
     "category": "Games",
     "url": "https://go.1ink.us/new-project",
     "image": "/new-project.png",
     "icon": "🚀",
     "tags": ["Game", "Fun"],
     "tech": ["React"],
     "featured": false,
     "year": 2025,
     "status": "live",
     "repo": null,
     "embedUrl": null,
     "accent": null,
     "relatedIds": [],
     "changelog": null
   }
   ```
   Run `npm run validate:projects` locally (the build runs the same check) —
   tags must already exist in `CATEGORIES`; add new tags there first (see
   below). The error names the project and the field. Its share page appears at
   `/p/<slugified-title>/`; set `"slug"` to choose a different one (and pin it
   before any later rename).

2. Add a screenshot source under `assets-source/` and run `npm run optimize-images`
   (or add optimized variants under `public/images/projects/`). It also writes
   the share image `public/images/og/<image-slug>.jpg` — commit it.

3. Optional fields: set `featured: true` for homepage prominence,
   `status: "beta"` / `"test-only"` / `"wip"` while not production-ready, `repo` for GitHub links,
   `relatedIds` for cross-links, `accent` for per-card neon theming,
   `requires` (e.g. `["webgpu", "webaudio"]`) for browser features it needs,
   `testUrl` for a separate test build, `gallery` (extra screenshots, each a
   source under `assets-source/` named `/<name>.png`) and `video` (a muted looping
   `.webm` ≤ 3 MiB in `public/videos/`, ideally with a `poster`) for Quick View media.

   Changing the *shape* of a project (a new field, a new enum value) means
   editing `src/data/project.schema.json` and running `npm run gen:schema`; see
   "Data Model".

### Adding a New Category

1. Update `CATEGORIES` in `src/constants.ts`
2. Add corresponding icon to `CATEGORY_ICONS` in the same file

### Modifying Card Effects

- **Tilt Sensitivity**: Edit the rotation multiplier in `components/Card/useCardTilt.ts` `handleMouseMove`
- **Hover Delay**: Modify `duration-700` and the 700ms timer in `components/Card/useCardHover.ts`
- **Parallax Depth**: Adjust `translateZ` values in `components/Card/CardGridFront.tsx`

---

## Troubleshooting

### Build Issues
- **Missing dist/**: Run `npm run build` before `python scripts/deploy.py`
- **CSS not loading**: Check `postcss.config.ts` has correct plugins

### Development Issues
- **Hot reload not working**: Ensure `vite.config.ts` plugins are correct
- **ESLint errors**: Check `eslint.config.ts` for React version compatibility

### Visual Issues
- **3D effects not working**: Check `perspective-container` has `perspective: 1000px`
- **Animations jerky**: Add `will-change: transform` to animated elements
- **Touch devices**: Effects automatically disable on devices without hover support

---

## Dependencies to Know

| Package | Purpose |
|---------|---------|
| `react`, `react-dom` | Core React |
| `vite` | Build tool and dev server |
| `@vitejs/plugin-react` | React Fast Refresh |
| `tailwindcss` | Utility-first CSS |
| `@tailwindcss/postcss` | Tailwind PostCSS plugin |
| `framer-motion` | Scroll velocity tracking, toast/modal animations |
| `react-force-graph-2d` | Neural Map view's force-directed graph |
| `eslint` | Linting |
| `eslint-plugin-react-hooks` | React Hooks rules |
| `eslint-plugin-react-refresh` | Fast Refresh rules |

---

## Cursor Cloud specific instructions

- Pure static Vite/React SPA — no backend, database, or external services. The dev server (`npm run dev`, http://localhost:5173) is the only process to run for local development. Dependencies are refreshed automatically on startup via `npm ci`.
- `npm run lint`, `npm run typecheck`, `npm run test:unit`, and `npm run build` are expected to pass clean. Treat failures in these gates as regressions to investigate.
- `npm run build` runs a `prebuild` (`optimize-images` + `generate-pwa-icons`, both use `sharp`) and a `postbuild` bundle-budget check, so a full build takes ~40s. Playwright browsers are not installed by the update script; run `npm run test:e2e:install` first if you need `npm run test:e2e` / `test:a11y`.
