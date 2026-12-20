// Shared domain types for the data layer (src/constants.ts, src/projectData.ts)
// and, over time, the hooks/components that consume them. See AGENTS.md's
// "TypeScript Migration" section for the phased conversion plan this file
// is step 3 of.
//
// The catalog entry types (`Project` and the unions/objects it is built from)
// are generated from src/data/project.schema.json; edit the schema, not them.
import type { Category, ConnectivityHealth, Project } from './data/project.types';

export type {
  Capability,
  Category,
  ConnectivityHealth,
  Project,
  ProjectGalleryItem,
  ProjectOrbit,
  ProjectOrbitElements,
  ProjectStatus,
  ProjectVideo,
} from './data/project.types';

export type DisplayMode = 'dense' | 'grid' | 'list' | 'matrix' | 'map' | 'constellation';

export type ThemeId = 'cyan' | 'purple' | 'emerald' | 'gold';

export type SortOption = 'Featured' | 'Newest' | 'A-Z' | 'Random' | 'Most Complex';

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

/**
 * A value the project browser can filter by: a Category, a specific tag
 * within one, or one of the two pseudo-filters `'All'` / `'Favorites'`.
 */
export type FilterTarget = Category | 'All' | 'Favorites' | (string & {});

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
