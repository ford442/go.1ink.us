import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import projects from '../src/data/projects.json' with { type: 'json' };
import { changelogDate, projectPagePath, renderProjectPage, renderSitemap } from '../vite-plugins/catalog/pageHtml.ts';
import { PUBLIC_DIR } from '../vite-plugins/catalog/paths.ts';
import { projectSlug } from '../vite-plugins/catalog/slug.ts';
import { renderNoscriptCatalog } from '../vite-plugins/noscriptCatalog.ts';
import { projectPages } from '../vite-plugins/projectPages.ts';

const make = (overrides = {}) => ({
  id: 1,
  title: 'Hyphon',
  description: 'A web DAW.',
  category: 'Music & Audio',
  url: 'https://go.1ink.us/hyphon',
  image: '/hyphon.png',
  icon: '🎹',
  tags: ['Audio', 'DAW'],
  tech: ['Web Audio API', 'React'],
  featured: true,
  year: 2024,
  status: 'live',
  repo: null,
  embedUrl: null,
  accent: '#a855f7',
  relatedIds: [],
  changelog: '2026-08-05 · Synth rack rewrite.',
  ...overrides,
});

const meta = (html, attr, name) => new RegExp(`<meta ${attr}="${name}" content="([^"]*)">`).exec(html)?.[1];

describe('project share page', () => {
  const page = renderProjectPage(make(), [make()]);

  it('carries the canonical URL and Open Graph + Twitter tags for this project', () => {
    assert.match(page, /<link rel="canonical" href="https:\/\/go\.1ink\.us\/p\/hyphon\/">/);
    assert.equal(meta(page, 'property', 'og:url'), 'https://go.1ink.us/p/hyphon/');
    assert.equal(meta(page, 'property', 'og:title'), 'Hyphon — Music &amp; Audio · go.1ink.us');
    assert.equal(meta(page, 'property', 'og:description'), 'A web DAW.');
    assert.equal(meta(page, 'name', 'twitter:title'), meta(page, 'property', 'og:title'));
    assert.equal(meta(page, 'name', 'twitter:card'), 'summary_large_image');
  });

  it('points og:image at the absolute 1200x630 JPEG with alt text', () => {
    assert.equal(meta(page, 'property', 'og:image'), 'https://go.1ink.us/images/og/hyphon.jpg');
    assert.equal(meta(page, 'name', 'twitter:image'), 'https://go.1ink.us/images/og/hyphon.jpg');
    assert.equal(meta(page, 'property', 'og:image:width'), '1200');
    assert.equal(meta(page, 'property', 'og:image:height'), '630');
    assert.equal(meta(page, 'property', 'og:image:alt'), 'Screenshot of Hyphon');
  });

  it('is a complete UTF-8 document with a heading, screenshot and a safe launch link', () => {
    assert.match(page, /^<!doctype html>/);
    assert.match(page, /<meta charset="utf-8">/);
    assert.match(page, /<h1>Hyphon<\/h1>/);
    assert.match(page, /<img src="\/images\/projects\/hyphon-1200\.webp"[^>]* alt="Screenshot of Hyphon"/);
    assert.match(page, /<a class="btn primary" href="https:\/\/go\.1ink\.us\/hyphon" target="_blank" rel="noopener noreferrer">Open Hyphon<\/a>/);
    assert.match(page, /<a href="\/\?q=Hyphon">See it in the Command Center<\/a>/);
    assert.doesNotMatch(page, /<script/);
  });

  it('shows the facts a visitor would want, with the changelog date formatted', () => {
    assert.match(page, /<dt>Built with<\/dt><dd>Web Audio API, React<\/dd>/);
    assert.match(page, /<dt>Latest change<\/dt><dd>AUG 5, 2026 — Synth rack rewrite\.<\/dd>/);
  });

  it('escapes catalog text everywhere it is interpolated', () => {
    const hostile = make({
      title: '<script>alert(1)</script> & "co"',
      description: '"><img src=x onerror=alert(1)>',
      tags: ['<b>'],
      tech: ['a&b'],
      url: 'https://example.com/?a="b"',
    });
    const html = renderProjectPage(hostile, [hostile]);
    assert.doesNotMatch(html, /<script>alert/);
    assert.doesNotMatch(html, /<img src=x/);
    assert.doesNotMatch(html, /<b>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;co&quot;/);
    assert.match(html, /href="https:\/\/example\.com\/\?a=&quot;b&quot;"/);
  });

  it('marks a non-live status, and only then', () => {
    assert.doesNotMatch(page, /class="status"/);
    assert.match(renderProjectPage(make({ status: 'beta' }), []), /<span class="status">BETA<\/span>/);
    assert.match(renderProjectPage(make({ status: 'test-only' }), []), /TEST ONLY/);
  });

  it('keeps an archived project out of the index but still serves it', () => {
    assert.match(page, /<meta name="robots" content="index, follow">/);
    assert.match(renderProjectPage(make({ status: 'archived' }), []), /<meta name="robots" content="noindex, follow">/);
  });

  it('falls back to the logo and a small card when the project has no screenshot', () => {
    const html = renderProjectPage(make({ image: null }), []);
    assert.equal(meta(html, 'property', 'og:image'), 'https://go.1ink.us/pwa/icon-512.png');
    assert.equal(meta(html, 'property', 'og:image:width'), '512');
    assert.equal(meta(html, 'name', 'twitter:card'), 'summary');
    assert.doesNotMatch(html, /<picture>/);
  });

  it('links related projects to their share pages and skips ones that are gone', () => {
    const other = make({ id: 2, title: 'Rain Chime', description: 'Chimes.', image: null });
    const html = renderProjectPage(make({ relatedIds: [2, 99] }), [make(), other]);
    assert.match(html, /<li><a href="\/p\/rain-chime\/">Rain Chime<\/a> — Chimes\.<\/li>/);
    assert.equal((html.match(/<li>/g) ?? []).length, 1, 'the unknown id 99 produces no entry');
    assert.doesNotMatch(html, /\/p\/undefined/);
    assert.doesNotMatch(page, /Related projects/);
  });

  it('offers a test build and source link only when the project has them', () => {
    const html = renderProjectPage(make({ testUrl: 'https://test.1ink.us/h/', repo: 'https://github.com/x/h' }), []);
    assert.match(html, />Test build<\/a>/);
    assert.match(html, />Source<\/a>/);
    assert.doesNotMatch(page, /Test build|Source<\/a>/);
  });

  it('lists the capabilities a project needs by their display names', () => {
    assert.match(renderProjectPage(make({ requires: ['webgpu', 'webaudio'] }), []), /<dt>Needs<\/dt><dd>WebGPU, Web Audio<\/dd>/);
  });

  it('only inlines a well-formed accent colour', () => {
    assert.match(page, /:root\{--accent:#a855f7\}/);
    assert.doesNotMatch(renderProjectPage(make({ accent: 'red;}</style>' }), []), /--accent:red/);
  });

  it('uses the explicit slug for its own URL', () => {
    const html = renderProjectPage(make({ title: 'Renamed', slug: 'hyphon' }), []);
    assert.equal(meta(html, 'property', 'og:url'), 'https://go.1ink.us/p/hyphon/');
  });
});

describe('sitemap', () => {
  const catalog = [
    make({ id: 1, title: 'Alpha', rank: 2, changelog: '2026-08-05 · x' }),
    make({ id: 2, title: 'Beta', rank: 1, changelog: null }),
    make({ id: 3, title: 'Gone', status: 'archived' }),
    make({ id: 4, title: 'Gamma', changelog: 'No date prefix here' }),
  ];
  const xml = renderSitemap(catalog);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  it('lists the hub first, then each indexable project in catalog order', () => {
    assert.deepEqual(locs, [
      'https://go.1ink.us/',
      'https://go.1ink.us/p/beta/',
      'https://go.1ink.us/p/alpha/',
      'https://go.1ink.us/p/gamma/',
    ]);
  });

  it('omits archived projects', () => {
    assert.doesNotMatch(xml, /gone/);
  });

  it('only claims a lastmod it can back with a full changelog date', () => {
    assert.match(xml, /<loc>https:\/\/go\.1ink\.us\/p\/alpha\/<\/loc>\n {4}<lastmod>2026-08-05<\/lastmod>/);
    assert.equal((xml.match(/<lastmod>/g) ?? []).length, 1);
    assert.equal(changelogDate(make({ changelog: '2026-08 · month only' })), null);
    assert.equal(changelogDate(make({ changelog: null })), null);
  });

  it('is well-formed sitemap XML with the XML declaration first', () => {
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
    assert.match(xml, /<\/urlset>\n$/);
  });
});

describe('the real catalog', () => {
  const slugs = new Set(projects.map(projectSlug));

  it('renders a page per project, each with its own canonical and a screenshot on disk', () => {
    for (const project of projects) {
      const html = renderProjectPage(project, projects);
      assert.match(html, new RegExp(`<link rel="canonical" href="https://go\\.1ink\\.us${projectPagePath(project)}">`), project.title);
      if (project.image) {
        const og = meta(html, 'property', 'og:image').replace('https://go.1ink.us', '');
        assert.ok(existsSync(path.join(PUBLIC_DIR, og)), `${project.title}: ${og} should exist (npm run optimize-images)`);
      }
    }
  });

  it('every internal /p/ link on every page resolves to a page that exists', () => {
    for (const project of projects) {
      const html = renderProjectPage(project, projects);
      for (const [, slug] of html.matchAll(/href="\/p\/([^"/]+)\/"/g)) {
        assert.ok(slugs.has(slug), `${project.title} links to /p/${slug}/ which is not generated`);
      }
    }
  });

  it('the sitemap covers every non-archived project exactly once', () => {
    const locs = [...renderSitemap(projects).matchAll(/<loc>https:\/\/go\.1ink\.us\/p\/([^/]+)\//g)].map((m) => m[1]);
    assert.equal(new Set(locs).size, locs.length);
    assert.deepEqual([...locs].sort(), projects.filter((p) => p.status !== 'archived').map(projectSlug).sort());
  });

  it('the no-JS catalog links each app to its share page', () => {
    const noscript = renderNoscriptCatalog(projects);
    for (const project of projects) assert.ok(noscript.includes(`href="${projectPagePath(project)}"`), project.title);
  });
});

describe('projectPages() plugin', () => {
  it('emits one index.html per project under p/<slug>/ plus sitemap.xml', () => {
    const emitted = [];
    projectPages().generateBundle.call({ emitFile: (file) => emitted.push(file) });
    const names = emitted.map((file) => file.fileName);
    assert.ok(names.includes('sitemap.xml'));
    for (const project of projects) assert.ok(names.includes(`p/${projectSlug(project)}/index.html`), project.title);
    assert.equal(names.length, projects.length + 1);
    assert.ok(emitted.every((file) => file.type === 'asset' && file.source.length > 0));
  });

  it('serves the same documents from the dev server and falls through for everything else', () => {
    let handler;
    projectPages().configureServer({ middlewares: { use: (fn) => { handler = fn; } } });
    const run = (url) => {
      const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
      let fellThrough = false;
      handler({ url }, res, () => { fellThrough = true; });
      return { res, fellThrough };
    };

    const hyphon = projects.find((p) => p.title === 'Hyphon');
    for (const url of ['/p/hyphon/', '/p/hyphon', '/p/hyphon/?x=1']) {
      const { res, fellThrough } = run(url);
      assert.equal(fellThrough, false, url);
      assert.equal(res.body, renderProjectPage(hyphon, projects), url);
      assert.equal(res.headers['Content-Type'], 'text/html; charset=utf-8');
    }
    assert.equal(run('/sitemap.xml').res.body, renderSitemap(projects));
    for (const url of ['/', '/p/nope/', '/p/', '/pixelocity', '/assets/x.js']) assert.equal(run(url).fellThrough, true, url);
  });
});
