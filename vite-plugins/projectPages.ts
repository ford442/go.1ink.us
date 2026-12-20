import type { Plugin } from 'vite'
import { readProjects } from './catalog/load'
import { renderProjectPage, renderSitemap } from './catalog/pageHtml'
import { projectSlug } from './catalog/slug'

/**
 * Emits a static share page per project at `/p/<slug>/index.html`, plus
 * `sitemap.xml` listing the hub and those pages, from src/data/projects.json.
 * The dev server serves the same documents on the fly, so `/p/<slug>/` and
 * `/sitemap.xml` can be checked without a build. Assumes the site is served
 * from `/` (Vite's default `base`), like the rest of the static files.
 *
 * Adds nothing to the JS bundle: the pages are standalone HTML.
 */
export function projectPages(): Plugin {
  return {
    name: 'project-pages',

    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0] ?? ''
        const send = (type: string, body: string): void => {
          res.setHeader('Content-Type', `${type}; charset=utf-8`)
          res.end(body)
        }

        try {
          if (pathname === '/sitemap.xml') return send('application/xml', renderSitemap(readProjects()))

          const match = /^\/p\/([a-z0-9-]+)\/?$/.exec(pathname)
          if (match) {
            const projects = readProjects()
            const project = projects.find((candidate) => projectSlug(candidate) === match[1])
            if (project) return send('text/html', renderProjectPage(project, projects))
          }
        } catch {
          // An unreadable catalog is reported by project-schema; fall through to Vite.
        }
        next()
      })
    },

    generateBundle() {
      const projects = readProjects()
      for (const project of projects) {
        this.emitFile({
          type: 'asset',
          fileName: `p/${projectSlug(project)}/index.html`,
          source: renderProjectPage(project, projects),
        })
      }
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: renderSitemap(projects) })
    },
  }
}
