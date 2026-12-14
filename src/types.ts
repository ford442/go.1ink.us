// Shared domain types for the data layer (src/constants.ts, src/projectData.ts)
// and, over time, the hooks/components that consume them. See AGENTS.md's
// "TypeScript Migration" section for the phased conversion plan this file
// is step 3 of.

export type DisplayMode = 'dense' | 'grid' | 'list' | 'matrix' | 'map' | 'constellation';

export type ThemeId = 'cyan' | 'purple' | 'emerald' | 'gold';

export type SortOption = 'Featured' | 'Newest' | 'A-Z' | 'Random' | 'Most Complex';

/**
 * Catalog lifecycle (distinct from reachability, `ConnectivityHealth`):
 * `live` stable and supported; `beta` public but still changing; `test-only`
 * exists only as a test build (don't send visitors to it as if it were
 * stable); `wip` in active development; `archived` kept for the record.
 */
export type ProjectStatus = 'live' | 'beta' | 'test-only' | 'archived' | 'wip';

/**
 * Browser features a project needs to run. The key set lives in
 * `CAPABILITY_LABELS` and the detectors in `lib/capabilities.ts`.
 */
export type Capability = 'webgpu' | 'webaudio' | 'midi' | 'wasm' | 'webcam';

/** Reachability from build-time probes (distinct from catalog `ProjectStatus`). */
export type ConnectivityHealth = 'live' | 'degraded' | 'unknown';

export interface ProjectHealthRecord {
  health: ConnectivityHealth;
  httpStatus: number | null;
  latencyMs: number | null;
  checkedAt: string | null;
  error?: string | null;
  /**
   * UTC date (`YYYY-MM-DD`) from the probed page's `Last-Modified` header: the
   * closest thing to a real deploy date the static hub can observe. Absent
   * when the server sends none (dynamic hosts) or sends an implausible value.
   */
  lastModified?: string | null;
}

export interface ProjectHealthSnapshot {
  generatedAt: string;
  source: 'ci' | 'local' | 'manual';
  projects: Record<string, ProjectHealthRecord>;
  summary: {
    live: number;
    degraded: number;
    unknown: number;
    total: number;
  };
}

export interface ResolvedProjectConnectivity extends ProjectHealthRecord {
  health: ConnectivityHealth;
  source: 'override' | 'probe' | 'default';
}

/**
 * User-facing performance preset; `'auto'` picks based on device signals.
 * `'random'` rolls a session-stable weighted subset of effect flags (see
 * `lib/performanceMode.ts`) instead of a fixed set.
 */
export type PerformanceMode = 'auto' | 'full' | 'balanced' | 'lite' | 'random';

/** Resolved feature gates derived from effective performance mode. */
export interface PerformanceFlags {
  starfield: boolean;
  particleNetwork: boolean;
  matrixRain: boolean;
  customCursor: boolean;
  warpTransition: boolean;
  cursorTrail: boolean;
  parallaxGrids: boolean;
  scrollVelocity: boolean;
  filmGrain: boolean;
  radarHud: boolean;
  /**
   * Card motion: tilt, idle float, hover lift, sibling blur/dim and the title
   * scramble. Opt-in only (explicit Full, or a Random roll); `auto` never sets it.
   */
  card3d: boolean;
  floatingDebris: boolean;
  ambientOrbs: boolean;
  /** 3D category constellation view (Three.js); falls back to 2D map when false. */
  constellation3d: boolean;
}

/** A project's explicit top-level grouping (`category` in projects.json; see constants.ts CATEGORIES). */
export type Category = 'Games' | 'Music & Audio' | 'Visual/Shaders' | 'Tools' | 'Maps/Exploration' | 'External';

/**
 * A value the project browser can filter by: a Category, a specific tag
 * within one, or one of the two pseudo-filters `'All'` / `'Favorites'`.
 */
export type FilterTarget = Category | 'All' | 'Favorites' | (string & {});

export interface Project {
  id: number;
  title: string;
  description: string;
  /** Explicit category — one per project; never inferred from tags. */
  category: Category;
  url: string;
  /** Path under `public/images/projects`, or null to fall back to the `icon` emoji. */
  image: string | null;
  icon: string;
  tags: string[];
  tech: string[];
  featured: boolean;
  /** Manual display order for the default "Featured" sort; lower sorts first. Unranked projects fall to the end of their group. */
  rank?: number;
  year: number;
  status: ProjectStatus;
  repo: string | null;
  embedUrl: string | null;
  accent: string | null;
  relatedIds: number[];
  changelog: string | null;
  /** Manual reachability override; wins over build-time probe data. */
  healthOverride?: ConnectivityHealth | null;
  /** Browser features this project needs; cards warn when one is missing. */
  requires?: Capability[];
  /** Optional separate test/staging build (http/https); cards show "Stable · Test build". */
  testUrl?: string | null;
  /**
   * Optional orbit for the Orbital Ops ground station (see src/lib/orbitalOps.ts).
   * Projects without one stay plain graph/constellation nodes.
   */
  orbit?: ProjectOrbit | null;
}

/**
 * Classical elements in JSON-friendly units (degrees, ISO epoch) — the
 * ground module's own `KeplerianElements` uses radians and a Date/ms epoch,
 * which can't be written by hand in projects.json. Give exactly one of
 * `meanMotionRevPerDay` / `semiMajorAxisKm`.
 */
export interface ProjectOrbitElements {
  /** ISO 8601 timestamp the elements are mean at. */
  epoch: string;
  meanMotionRevPerDay?: number;
  semiMajorAxisKm?: number;
  eccentricity: number;
  inclinationDeg: number;
  raanDeg: number;
  argPerigeeDeg: number;
  meanAnomalyDeg: number;
}

/** Exactly one of `tle` (two or three lines, newline-separated) or `elements`. */
export interface ProjectOrbit {
  tle?: string;
  elements?: ProjectOrbitElements;
}

/** Project as enhanced at module load in app/App.tsx for O(1) tag/category lookups. */
export interface EnhancedProject extends Project {
  tagSet: Set<string>;
  categorySet: Set<Category>;
}

export interface CategoryButtonStyle {
  activeClass: string;
  tagClass: string;
}

/** Portable favorites collection for export/import and URL packs. */
export interface LoadoutPack {
  version: 1;
  name?: string;
  ids: number[];
}

/** Named loadout persisted in localStorage. */
export interface Loadout extends Omit<LoadoutPack, 'name'> {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoadoutStore {
  version: 1;
  loadouts: Loadout[];
}

/** Major feature update / changelog dispatch derived from project catalog. */
export interface Transmission {
  id: string;
  projectId: number;
  project: Project;
  date: string;
  formattedDate: string;
  summary: string;
  raw: string;
}
