import { fileURLToPath } from 'node:url'

/**
 * Where the catalog build tooling finds things. Everything is derived from
 * this file's location so it works the same under `vite`, `tsx` and the unit
 * tests, whatever the working directory is.
 */
const fromRoot = (relative: string): string => fileURLToPath(new URL(`../../${relative}`, import.meta.url))

export const ROOT_DIR = fromRoot('')
export const PUBLIC_DIR = fromRoot('public')
export const ASSETS_SOURCE_DIR = fromRoot('assets-source')
export const PROJECTS_PATH = fromRoot('src/data/projects.json')
export const SCHEMA_PATH = fromRoot('src/data/project.schema.json')
export const GENERATED_TYPES_PATH = fromRoot('src/data/project.types.ts')
export const HEALTH_PATH = fromRoot('src/data/projectHealth.json')

/** Canonical origin; keep in step with the `<link rel="canonical">` in index.html. */
export const SITE_ORIGIN = 'https://go.1ink.us'
