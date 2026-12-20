import { getProjectImageSources } from '../../src/lib/projectImages'
import { CAPABILITY_LABELS } from '../../src/lib/capabilityLabels'
import { PROJECT_STATUS_DISPLAY } from '../../src/lib/projectStatus'
import { parseChangelog } from '../../src/lib/transmissions'
import type { Project } from '../../src/types'
import { escapeHtml } from './html'
import { OG_IMAGE_SIZE, projectOgImagePath } from './imageFiles'
import { SITE_ORIGIN } from './paths'
import { projectSlug } from './slug'

/**
 * Static share pages (`/p/<slug>/`) and the sitemap. Pure functions of the
 * catalog, so the build, the dev server and the tests all render the same
 * bytes. The pages are plain HTML with inline CSS and no script: they exist so
 * a pasted link unfurls with the project's own title, description and
 * screenshot, and so crawlers have a real document per project.
 */

const FALLBACK_IMAGE = { path: '/pwa/icon-512.png', width: 512, height: 512 } as const

/** URL path of a project's share page. */
export const projectPagePath = (project: Project): string => `/p/${projectSlug(project)}/`

const absolute = (urlPath: string): string => `${SITE_ORIGIN}${urlPath}`

/** `YYYY-MM-DD` of a project's latest dated changelog entry, or null. */
export function changelogDate(project: Pick<Project, 'changelog' | 'year'>): string | null {
  if (!project.changelog?.trim()) return null
  const { date } = parseChangelog(project.changelog, project.year)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
}

const STYLE = `
:root{color-scheme:dark;--accent:#22d3ee}
*{box-sizing:border-box}
body{margin:0;background:#0f172a;color:#e2e8f0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:#67e8f9}a:hover{color:#a5f3fc}
a:focus-visible{outline:2px solid #67e8f9;outline-offset:3px}
.bar{max-width:48rem;margin:0 auto;padding:1rem;font-size:.9rem}
main{max-width:48rem;margin:0 auto;padding:0 1rem 3rem}
.eyebrow{margin:0;color:#94a3b8;font-size:.9rem}
h1{margin:.25rem 0 .5rem;font-size:2rem;line-height:1.2}
.status{display:inline-block;margin-left:.5rem;padding:.1rem .5rem;border:1px solid currentColor;border-radius:999px;font-size:.7rem;letter-spacing:.08em;vertical-align:middle}
.lede{font-size:1.15rem;color:#cbd5e1}
.hero{display:block;margin:1.5rem 0;border:1px solid var(--accent);border-radius:.75rem;overflow:hidden;background:#020617}
.hero img{display:block;width:100%;height:auto;aspect-ratio:${OG_IMAGE_SIZE.width}/${OG_IMAGE_SIZE.height};object-fit:cover}
.actions{display:flex;flex-wrap:wrap;gap:.75rem;margin:1.5rem 0}
.btn{display:inline-block;padding:.6rem 1.1rem;border-radius:.5rem;border:1px solid #67e8f9;color:#67e8f9;text-decoration:none;font-weight:600}
.btn.primary{background:#67e8f9;color:#0f172a}
.btn:hover{background:#a5f3fc;color:#0f172a}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.4rem 1.25rem;margin:2rem 0}
dt{color:#94a3b8}dd{margin:0}
h2{font-size:1.1rem;margin:2rem 0 .5rem}
ul.related{padding-left:1.1rem}
footer{max-width:48rem;margin:0 auto;padding:1.5rem 1rem 3rem;border-top:1px solid #1e293b;color:#94a3b8;font-size:.9rem}
`

function metaImage(project: Project): { url: string; width: number; height: number; alt: string } {
  if (project.image === null) {
    return { url: absolute(FALLBACK_IMAGE.path), width: FALLBACK_IMAGE.width, height: FALLBACK_IMAGE.height, alt: '1ink Command Center logo' }
  }
  return {
    url: absolute(projectOgImagePath(project.image)),
    width: OG_IMAGE_SIZE.width,
    height: OG_IMAGE_SIZE.height,
    alt: `Screenshot of ${project.title}`,
  }
}

function hero(project: Project): string {
  if (project.image === null) return ''
  const sources = getProjectImageSources(project.image, 'modal')
  const sizes = '(min-width: 768px) 46rem, 100vw'
  return `    <div class="hero">
      <picture>
        <source type="image/avif" srcset="${escapeHtml(sources.avifSrcSet)}" sizes="${sizes}">
        <source type="image/webp" srcset="${escapeHtml(sources.webpSrcSet)}" sizes="${sizes}">
        <img src="${escapeHtml(sources.fallbackSrc)}" width="${OG_IMAGE_SIZE.width}" height="${OG_IMAGE_SIZE.height}" alt="${escapeHtml(`Screenshot of ${project.title}`)}" fetchpriority="high">
      </picture>
    </div>
`
}

function facts(project: Project): string {
  const rows: Array<[string, string]> = [
    ['Category', escapeHtml(project.category)],
    ['Year', String(project.year)],
    ['Built with', escapeHtml(project.tech.join(', '))],
    ['Tags', escapeHtml(project.tags.join(', '))],
  ]
  if (project.requires && project.requires.length > 0) {
    rows.push(['Needs', escapeHtml(project.requires.map((capability) => CAPABILITY_LABELS[capability]).join(', '))])
  }
  if (project.changelog?.trim()) {
    const { formattedDate, summary } = parseChangelog(project.changelog, project.year)
    rows.push(['Latest change', escapeHtml(`${formattedDate} — ${summary}`)])
  }
  return `    <dl>\n${rows.map(([term, detail]) => `      <dt>${term}</dt><dd>${detail}</dd>`).join('\n')}\n    </dl>\n`
}

function related(project: Project, catalog: Project[]): string {
  const items = project.relatedIds
    .map((id) => catalog.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is Project => candidate !== undefined)
  if (items.length === 0) return ''
  const links = items.map((item) => `      <li><a href="${escapeHtml(projectPagePath(item))}">${escapeHtml(item.title)}</a> — ${escapeHtml(item.description)}</li>`)
  return `    <h2>Related projects</h2>\n    <ul class="related">\n${links.join('\n')}\n    </ul>\n`
}

/** The complete HTML document for one project's share page. */
export function renderProjectPage(project: Project, catalog: Project[]): string {
  const canonical = absolute(projectPagePath(project))
  const image = metaImage(project)
  const heading = `${project.title} — ${project.category} · go.1ink.us`
  const description = escapeHtml(project.description)
  const status = PROJECT_STATUS_DISPLAY[project.status]
  const indexable = project.status !== 'archived'

  const actions = [
    `<a class="btn primary" href="${escapeHtml(project.url)}" target="_blank" rel="noopener noreferrer">Open ${escapeHtml(project.title)}</a>`,
    project.testUrl ? `<a class="btn" href="${escapeHtml(project.testUrl)}" target="_blank" rel="noopener noreferrer">Test build</a>` : '',
    project.repo ? `<a class="btn" href="${escapeHtml(project.repo)}" target="_blank" rel="noopener noreferrer">Source</a>` : '',
  ].filter(Boolean)

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(heading)}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${canonical}">
  <meta name="robots" content="${indexable ? 'index, follow' : 'noindex, follow'}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="go.1ink.us">
  <meta property="og:url" content="${canonical}">
  <meta property="og:title" content="${escapeHtml(heading)}">
  <meta property="og:description" content="${description}">
  <meta property="og:image" content="${escapeHtml(image.url)}">
  <meta property="og:image:width" content="${image.width}">
  <meta property="og:image:height" content="${image.height}">
  <meta property="og:image:alt" content="${escapeHtml(image.alt)}">
  <meta name="twitter:card" content="${project.image === null ? 'summary' : 'summary_large_image'}">
  <meta name="twitter:title" content="${escapeHtml(heading)}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${escapeHtml(image.url)}">
  <meta name="twitter:image:alt" content="${escapeHtml(image.alt)}">
  <meta name="theme-color" content="#0f172a">
  <link rel="icon" type="image/png" sizes="192x192" href="/pwa/icon-192.png">
  <style>${STYLE}${project.accent && /^#[0-9a-fA-F]{6}$/.test(project.accent) ? `:root{--accent:${project.accent}}` : ''}</style>
</head>
<body>
  <header class="bar"><a href="/">← go.1ink.us</a> / <a href="${escapeHtml(`/?filters=${encodeURIComponent(project.category)}`)}">${escapeHtml(project.category)}</a></header>
  <main>
    <article>
    <p class="eyebrow"><span aria-hidden="true">${escapeHtml(project.icon)}</span> ${escapeHtml(project.category)}</p>
    <h1>${escapeHtml(project.title)}${project.status === 'live' ? '' : ` <span class="status">${escapeHtml(status.label)}</span>`}</h1>
    <p class="lede">${description}</p>
${hero(project)}    <p class="actions">${actions.join(' ')}</p>
${facts(project)}${related(project, catalog)}    </article>
  </main>
  <footer>
    <p>${escapeHtml(project.title)} is part of the <a href="/">go.1ink.us</a> catalog of browser-based apps. <a href="${escapeHtml(`/?q=${encodeURIComponent(project.title)}`)}">See it in the Command Center</a>.</p>
  </footer>
</body>
</html>
`
}

/** sitemap.xml: the hub plus one entry per indexable project page. */
export function renderSitemap(catalog: Project[]): string {
  const ordered = catalog
    .filter((project) => project.status !== 'archived')
    .sort((a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) || a.id - b.id)

  const entries = ordered.map((project) => {
    const lastmod = changelogDate(project)
    return `  <url>\n    <loc>${escapeHtml(absolute(projectPagePath(project)))}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}\n  </url>`
  })

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${SITE_ORIGIN}/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
${entries.join('\n')}
</urlset>
`
}
