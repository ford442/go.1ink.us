import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { CATEGORIES } from '../src/constants'
import type { Project } from '../src/types'
import { escapeHtml } from './catalog/html'
import { projectPagePath } from './catalog/pageHtml'

/**
 * Injects a static `<noscript>` catalog into `index.html`, generated from
 * `src/data/projects.json`, so crawlers and no-JS visitors see the apps
 * instead of an empty `#root`. Runs in dev and build; adds nothing to the JS
 * bundle (index.html is not counted by the bundle budget).
 */

const PROJECTS_PATH = fileURLToPath(new URL('../src/data/projects.json', import.meta.url))

const byRank = (a: Project, b: Project): number =>
  (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) || a.id - b.id

export function renderNoscriptCatalog(projects: Project[]): string {
  const visible = projects.filter((p) => p.status !== 'archived')
  const sections = (Object.keys(CATEGORIES) as Project['category'][])
    .map((category) => {
      const items = visible.filter((p) => p.category === category).sort(byRank)
      if (items.length === 0) return ''
      const rows = items
        .map(
          (p) =>
            `        <li><a href="${escapeHtml(p.url)}" style="color:#67e8f9">${escapeHtml(p.title)}</a> — ${escapeHtml(p.description)} (<a href="${escapeHtml(projectPagePath(p))}" style="color:#67e8f9">details</a>)</li>`,
        )
        .join('\n')
      return `      <h2 style="font-size:1.1rem;margin:1.5rem 0 0.5rem">${escapeHtml(category)}</h2>\n      <ul>\n${rows}\n      </ul>`
    })
    .filter(Boolean)
    .join('\n')

  return `<noscript>
    <main style="max-width:48rem;margin:0 auto;padding:2rem 1rem;color:#e2e8f0;font-family:system-ui,sans-serif;line-height:1.5">
      <h1 style="font-size:1.5rem;margin:0 0 0.5rem">go.1ink.us — 1ink Command Center</h1>
      <p>A catalog of browser-based apps: games, music tools, shader experiments and more. The interactive dashboard needs JavaScript; every project below opens as a normal link.</p>
${sections}
    </main>
  </noscript>`
}

export function noscriptCatalog(): Plugin {
  return {
    name: 'noscript-catalog',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const projects = JSON.parse(readFileSync(PROJECTS_PATH, 'utf8')) as Project[]
        return html.replace('<div id="root"></div>', `<div id="root"></div>\n  ${renderNoscriptCatalog(projects)}`)
      },
    },
  }
}
