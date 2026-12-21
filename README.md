# go.1ink.us

The central launchpad for 1ink.us projects — a React + Vite dashboard with a
retro-futuristic "terminal OS" aesthetic: 3D holographic project cards, a
command-line interface, a force-graph "Neural Map" view, and a full theming
system, on top of standard search/filter/sort browsing.

## Requirements

- Node.js `^20.19.0 || >=22.12.0` (required by Vite 7)

## Features

- **Project Portfolio**: Card-based grid, list, and dense "matrix" layouts, plus an interactive force-graph "Neural Map" view (`react-force-graph-2d`) that clusters projects by shared tags
- **3D Constellation View**: A `@react-three/fiber` scene that places every project as a star clustered by category, with fly-to-select navigation; falls back to the 2D Neural Map when WebGL is unavailable or performance mode is Lite
- **Offline-ready PWA**: Installable with an auto-updating service worker (`vite-plugin-pwa`) that precaches the app shell for offline browsing
- **Loadouts**: Save, apply, share (via URL), export/import, and delete named snapshots of your favorites list from the sidebar
- **Transmissions**: A live changelog feed (sidebar rail, dedicated panel, and a "Recently Updated" strip in dense view) surfacing each project's latest patch notes
- **Search & Filter**: Real-time search with keyboard shortcuts (`/` to focus, `Cmd/Ctrl+K` for the Omni Command Palette), hierarchical category/tag filtering, and sortable results — all synced to the URL (`?filters=&q=&sort=&view=`) for deep linking
- **Terminal**: A command-line bar (backtick to open) with autocomplete and commands like `filter`, `sort`, `view`, `theme`, `sound`, `crt`, `matrix`, `perf`, `holo`, `lockdown`, `open <id>`, and `fav <id>` — see `help` in-app for the full list
- **Omni Command Palette**: `Cmd/Ctrl+K` opens a fuzzy-searchable command menu for themes, layout, effects, and navigation
- **Favorites**: Drag-and-drop reorderable favorites list, persisted locally
- **Themes**: Four color themes (cyan/purple/emerald/gold), a CRT scanline/vignette effect, and a Matrix-rain background mode, all toggleable from the header, terminal, or Omni Palette
- **Data Mode (X-ray)**: Hold `Alt` to swap every card for its raw JSON payload
- **God Mode**: Enter the Konami code for an "overclocked" visual state
- **System Lockdown**: A terminal-triggered protocol that blocks interaction with a full-screen alert overlay
- **Idle Screensaver**: Triggers automatically after 60s of inactivity
- **Boot Sequence**: A biometric-style boot screen exists in the code but is bypassed by default for public access; set `sessionStorage.curator_booted` accordingly to re-enable it locally
- **3D Card Effects**: Mouse-tracking tilt, holographic sheen, specular glare, and a flip-to-diagnostics back face, all respecting `prefers-reduced-motion` and disabled on touch devices

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Build for production:
   ```bash
   npm run build
   ```

4. Preview the production build locally:
   ```bash
   npm run preview
   ```

5. Lint:
   ```bash
   npm run lint
   ```

## Project Structure

```
src/
  app/          # Thin App.tsx composition root + context/ domain providers
  components/   # UI: header, sidebar, cards, terminal, overlays, holo-terminal
  effects/      # Ambient/decorative visuals: starfield, matrix rain, particle network, radar HUD, screensaver, cursor trail
  hooks/        # Feature and utility hooks (persisted state, URL sync, idle protocol, favorites, toasts, …)
  lib/          # SoundSystem (procedural Web Audio SFX engine)
  ground/       # Dependency-free orbital-visibility math (geodesy, ground station, TLE, passes) — not yet wired into the UI
packages/
  visual-core/  # Optional C++ (Emscripten) simulation core for the ambient visuals; prebuilt .wasm is committed
  orbit-core/   # C++ (Emscripten) SGP4/SDP4 propagator for Orbital Ops; prebuilt .wasm is committed
  data/         # projects.json catalog, project.schema.json (the schema), generated project.types.ts
  styles/       # Tailwind entry point + theme CSS variables
```

In Full performance mode the particle network, starfield and matrix rain run on a C++ core compiled to
WebAssembly inside the visuals worker (falling back to the TypeScript engines if it can't load). Orbital Ops
propagates TLE orbits with SGP4 from a second C++ core (`packages/orbit-core`, verified against the published
Vallado et al. test set), fetched only when Orbital Ops runs. The JS app has no `compile_commands.json`; the
C++ packages do. Changing them needs the Emscripten SDK and `npm run build:wasm`. `npm run build` never
does, because it uses the committed prebuilt `.wasm` files.

See `AGENTS.md` for the full architecture deep dive (context domains, hook composition, Card layout variants, etc.).

## Customization

To add your own projects, edit `src/data/projects.json` and update the
project objects with your own information (id, title, description, url,
image, icon, tags, tech). Tags must map to a category in
`src/constants.ts`, the shared runtime and validation source.

The catalog is checked at build time against `src/data/project.schema.json`
(plus a few cross-record rules), so a typo fails `npm run build` and
`npm run validate:projects` with a message naming the project and field; nothing
is validated in the browser. The schema also generates the TypeScript `Project`
type (`npm run gen:schema`). Every project gets a static share page at
`/p/<slug>/` (Open Graph tags and a 1200×630 preview image) and an entry in the
generated `sitemap.xml`. Projects may also carry a Quick View `gallery` and a
looping `video`; see `AGENTS.md` ("Data Model") for the details.

## Deployment

CI deploys the tested build to production after all checks pass on a push to
`main`. Configure the repository Actions secret `DEPLOY_TOKEN` with the deploy
service's token. Pull requests never deploy; a missing token or failed upload
fails CI. Main runs are serialized and superseded commits are skipped before
deployment. A failed CI run must be fixed and rerun before it can deploy.

For a manual deployment:

```bash
npm run build
python scripts/deploy.py
```

`scripts/deploy.py` uploads `dist/` to `storage.noahcohn.com`, which
extracts it and pushes the files to the production server. Set `DEPLOY_TOKEN`
in the environment if the deploy service requires it. Each deployment uploads
the complete build rather than relying on file sizes to detect changes. No
SFTP credentials are stored in this repo.

## Privacy & analytics

This dashboard ships **no third-party analytics scripts** (no Google Analytics,
no ad pixels, no social trackers). Usage insight is optional and
privacy-first:

| What | Where | Notes |
|------|-------|-------|
| Project launches | Browser `localStorage` | Counted when you click **Open External** / **Open App** — not on quick-view opens |
| Filter usage | Browser `localStorage` | Aggregate counts per filter tag/category |
| Display mode | Browser `localStorage` | Grid / list / matrix / map switches |
| Operator Profile | Sidebar | Shows your personal launch history from local stats only |
| Optional beacon | Self-hosted endpoint | Only when `VITE_ANALYTICS_BEACON_URL` is set at build time |

**Disable completely**

- **Runtime:** in DevTools console:
  `localStorage.setItem('curator_analytics_disabled', 'true')` then reload.
  Re-enable with `localStorage.removeItem('curator_analytics_disabled')`.
- **Build-time:** set `VITE_ANALYTICS_DISABLED=true` before `npm run build`.

**Optional aggregate beacon**

To POST anonymous event aggregates to a self-hosted endpoint (e.g.
`storage.noahcohn.com`):

```bash
VITE_ANALYTICS_BEACON_URL=https://storage.noahcohn.com/analytics npm run build
```

Payloads contain only `{ event, payload, ts }` — project id, filter name, or
display mode. No cookies, no fingerprinting, no IP stored by the client. Beacon
requests are fire-and-forget (`sendBeacon` / `fetch` with `keepalive`).

Clear local stats: `localStorage.removeItem('curator_operator_stats')`.

## Accessibility

The dashboard targets **keyboard-only** use and screen-reader compatibility:

| Area | Behavior |
|------|----------|
| Search | `/` focuses the sidebar search; results count is announced via a live region |
| Filters | Category/tag buttons are real `<button>` elements with visible labels |
| Projects | Arrow keys move focus between cards; Enter/Space opens quick view |
| Omni palette | `Ctrl/Cmd+K` — dialog with focus trap; ↑↓ navigate, Enter selects |
| Terminal | `` ` `` toggles the command bar; output uses `role="log"` |
| Toasts | `aria-live` region + screen-reader announcements |
| Activity feed | `role="log"` with polite live updates |
| Custom cursor | Disabled when `prefers-reduced-motion` or `forced-colors` is active |
| Skip link | First Tab stop is "Skip to content", which jumps to `main#main-content` |
| Motion | Card tilt, idle float, hover lift, sibling blur and title scramble are off by default (opt in with Perf: Full) and never run under `prefers-reduced-motion`; warp/glitch/idle screensaver also respect reduced-motion; Lite perf mode disables heavy FX |

Press **`?`** in-app for the full keyboard map (also documented below).

### Keyboard map

| Key | Action |
|-----|--------|
| `/` | Focus project search |
| `Ctrl/Cmd+K` | Omni command palette |
| `` ` `` | Toggle terminal |
| `L` | Cycle layout (grid → matrix → list → map → constellation) |
| `Alt` (hold) | Data mode (raw JSON on cards) |
| `↓` from search | Focus first matching project card |
| Arrow keys | Move between project cards |
| `Enter` / `Space` | Open quick view for focused card |
| `Esc` | Close modal, palette, terminal, or cheatsheet |
| `?` | Toggle keyboard shortcuts cheatsheet |
| Konami code | God Mode |

### CI

`npm run test:a11y` runs Playwright + **axe-core** against the home page and quick-view modal (fails on critical/serious violations) and verifies the keyboard-only browse path.
