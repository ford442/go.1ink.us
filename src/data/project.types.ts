// @generated from src/data/project.schema.json by vite-plugins/catalog/generateTypes.ts.
// Do not edit by hand: change the schema, then run `npm run gen:schema`.
// (The dev server rewrites this file when the schema changes; `npm run build` and
// `npm run validate:projects` fail when it is stale.)

/**
 * A project's explicit top-level grouping (`category` in projects.json; see constants.ts
 * CATEGORIES).
 */
export type Category = 'Games' | 'Music & Audio' | 'Visual/Shaders' | 'Tools' | 'Maps/Exploration' | 'External';

/**
 * Catalog lifecycle (distinct from reachability, `ConnectivityHealth`): `live` stable and
 * supported; `beta` public but still changing; `test-only` exists only as a test build (don't send
 * visitors to it as if it were stable); `wip` in active development; `archived` kept for the
 * record.
 */
export type ProjectStatus = 'live' | 'beta' | 'test-only' | 'archived' | 'wip';

/**
 * Browser features a project needs to run. The key set lives in `CAPABILITY_LABELS` and the
 * detectors in `lib/capabilities.ts`.
 */
export type Capability = 'webgpu' | 'webaudio' | 'midi' | 'wasm' | 'webcam';

/** Reachability from build-time probes (distinct from catalog `ProjectStatus`). */
export type ConnectivityHealth = 'live' | 'degraded' | 'unknown';

/**
 * Classical elements in JSON-friendly units (degrees, ISO epoch) — the ground module's own
 * `KeplerianElements` uses radians and a Date/ms epoch, which can't be written by hand in
 * projects.json. Give exactly one of `meanMotionRevPerDay` / `semiMajorAxisKm`.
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

/**
 * Exactly one of `tle` (two or three lines, newline-separated) or `elements`. Only the shape is
 * declared here: ranges, the exactly-one rules, TLE checksums and perigee clearance are enforced
 * by src/lib/validateOrbit.ts, which the lazy Orbital Ops chunk also uses.
 */
export interface ProjectOrbit {
  tle?: string;
  elements?: ProjectOrbitElements;
}

export interface ProjectGalleryItem {
  /** Source PNG under assets-source/, as for `Project.image`. */
  image: string;
  /** What the screenshot shows, for screen readers. */
  alt: string;
  /** Optional visible caption. */
  caption?: string;
}

export interface ProjectVideo {
  /**
   * WebM file under public/videos/, written as `/videos/name.webm`. Keep clips short and small (see
   * MAX_VIDEO_BYTES in vite-plugins/catalog/rules.ts).
   */
  src: string;
  /** Still shown before the clip plays; defaults to the project's own `image`. */
  poster?: string;
  /** Short text alternative for the clip, for screen readers. */
  label: string;
}

/**
 * One catalog entry in src/data/projects.json. This file is the single definition of the entry's
 * shape: the TypeScript types in project.types.ts are generated from it (`npm run gen:schema`) and
 * the catalog is validated against it at build time (see vite-plugins/projectSchema.ts). Rules
 * that need other records, files on disk or physics live in vite-plugins/catalog/rules.ts, not
 * here.
 */
export interface Project {
  /**
   * Stable identity. `relatedIds`, `?ids=` share links and the health snapshot all refer to it, so
   * never renumber.
   */
  id: number;
  title: string;
  description: string;
  /**
   * Permalink segment of the project's share page, `/p/<slug>/`. Defaults to the slugified title;
   * set it before renaming a title whose page has already been shared, so the old link keeps
   * working.
   */
  slug?: string;
  /** Explicit category — one per project; never inferred from tags. */
  category: Category;
  url: string;
  /**
   * Source PNG under assets-source/, written as `/slug.png`; null falls back to the `icon` emoji.
   * `npm run optimize-images` derives the responsive and Open Graph variants from it.
   */
  image: string | null;
  icon: string;
  /**
   * Every tag must be declared in CATEGORIES (src/constants.ts); tags only drive the sidebar's
   * sub-filters.
   */
  tags: string[];
  /** Tech-stack badges. */
  tech: string[];
  featured: boolean;
  /**
   * Manual display order for the default "Featured" sort; lower sorts first. Unranked projects fall
   * to the end of their group. Ranks are unique across the catalog.
   */
  rank?: number;
  year: number;
  status: ProjectStatus;
  repo: string | null;
  /** Iframe preview URL; the host must be embed-allowlisted (src/lib/projectEmbed.ts). */
  embedUrl: string | null;
  /** Per-project neon, `#RRGGBB`. */
  accent: string | null;
  /** Other projects in this hub, by id. */
  relatedIds: number[];
  /** Latest change as `YYYY-MM-DD · summary`; feeds the Patch Feed and Recently Updated shelf. */
  changelog: string | null;
  /** Manual reachability override; wins over build-time probe data. */
  healthOverride?: ConnectivityHealth | null;
  /** Browser features this project needs; cards warn when one is missing. */
  requires?: Capability[];
  /**
   * Optional separate test/staging build (http/https, different from `url`); cards show "Stable ·
   * Test build".
   */
  testUrl?: string | null;
  /**
   * Optional orbit for the Orbital Ops ground station (see src/lib/orbitalOps.ts). Projects without
   * one stay plain graph/constellation nodes.
   */
  orbit?: ProjectOrbit | null;
  /**
   * Extra screenshots shown in Quick View, lazy-loaded. Each goes through the same image pipeline as
   * `image` (drop the PNG in assets-source/).
   */
  gallery?: ProjectGalleryItem[];
  /** Short silent looping clip shown in Quick View, fetched only when it is about to play. */
  video?: ProjectVideo;
}
