import { readFileSync } from 'node:fs'
import type { Project } from '../../src/types'
import { PROJECTS_PATH } from './paths'

/** The raw catalog. Not validated: callers that need that go through validateCatalog. */
export function readCatalog(): unknown {
  return JSON.parse(readFileSync(PROJECTS_PATH, 'utf8'))
}

/** The catalog as the plugins render it. Trusts the shape; projectSchema() has already validated it. */
export function readProjects(): Project[] {
  return readCatalog() as Project[]
}
