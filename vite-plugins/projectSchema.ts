import type { Plugin, ResolvedConfig } from 'vite'
import { checkGeneratedTypes, writeGeneratedTypes } from './catalog/generateTypes'
import { readCatalog } from './catalog/load'
import { GENERATED_TYPES_PATH, PROJECTS_PATH, SCHEMA_PATH } from './catalog/paths'
import { formatProblems, validateCatalog } from './catalog/validate'

/**
 * Build-time gate for the project catalog (src/data/projects.json), driven by
 * src/data/project.schema.json:
 *
 * - `vite build` validates the whole catalog against the schema and the
 *   catalog rules and fails with every problem listed, and fails when the
 *   generated `project.types.ts` is out of date with the schema.
 * - `vite` (dev) rewrites `project.types.ts` when the schema changes and
 *   reports catalog problems in the terminal and the browser overlay instead
 *   of killing the server, so a half-typed edit does not end the session.
 *
 * Nothing here reaches the browser: the entry bundle ships no validator and
 * trusts a catalog this plugin already approved.
 */
export function projectSchema(): Plugin {
  let config: ResolvedConfig

  const problems = (): string[] => {
    try {
      return validateCatalog(readCatalog(), { publicDir: config.publicDir })
    } catch (error) {
      return [`could not read the catalog: ${error instanceof Error ? error.message : String(error)}`]
    }
  }

  return {
    name: 'project-schema',

    configResolved(resolved) {
      config = resolved
    },

    buildStart() {
      this.addWatchFile(SCHEMA_PATH)
      this.addWatchFile(PROJECTS_PATH)

      if (config.command === 'serve') {
        if (writeGeneratedTypes()) config.logger.info('project.types.ts regenerated from project.schema.json')
        const found = problems()
        if (found.length > 0) config.logger.error(formatProblems(found))
        return
      }

      if (!checkGeneratedTypes().fresh) {
        this.error(`${GENERATED_TYPES_PATH} is out of date with project.schema.json. Run \`npm run gen:schema\` and commit the result.`)
      }
      const found = problems()
      if (found.length > 0) this.error(formatProblems(found))
    },

    configureServer(server) {
      const report = (): void => {
        const found = problems()
        if (found.length === 0) return
        const message = formatProblems(found)
        config.logger.error(message)
        server.ws.send({ type: 'error', err: { message, stack: '', plugin: 'project-schema' } })
      }

      server.watcher.on('change', (file) => {
        if (file === SCHEMA_PATH) {
          if (writeGeneratedTypes()) config.logger.info('project.types.ts regenerated from project.schema.json')
          report()
        } else if (file === PROJECTS_PATH) {
          report()
        }
      })

      // A page that loads while the catalog is already broken still gets the overlay.
      server.ws.on('connection', report)
    },
  }
}
