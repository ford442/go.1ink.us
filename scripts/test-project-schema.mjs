import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import projects from '../src/data/projects.json' with { type: 'json' };
import { checkGeneratedTypes, generateProjectTypes, readProjectSchema } from '../vite-plugins/catalog/generateTypes.ts';
import { projectImagePaths, projectOgImagePath } from '../vite-plugins/catalog/imageFiles.ts';
import { PUBLIC_DIR } from '../vite-plugins/catalog/paths.ts';
import { MAX_VIDEO_BYTES } from '../vite-plugins/catalog/rules.ts';
import { projectSlug, slugify } from '../vite-plugins/catalog/slug.ts';
import { assertValidCatalog, CatalogValidationError, validateCatalog } from '../vite-plugins/catalog/validate.ts';

// A minimal valid entry; every test changes one thing and looks at the problems.
const entry = (overrides = {}) => ({
  id: 1,
  title: 'App',
  description: 'Desc',
  category: 'Games',
  url: 'https://example.com/app',
  image: null,
  icon: '💎',
  tags: ['Game'],
  tech: ['JS'],
  featured: false,
  year: 2023,
  status: 'live',
  repo: null,
  embedUrl: null,
  accent: null,
  relatedIds: [],
  changelog: null,
  ...overrides,
});

const problemsFor = (overrides, options) => validateCatalog([entry(overrides)], options).join('\n');

describe('generated project types', () => {
  it('the committed project.types.ts is in step with the schema', () => {
    assert.equal(checkGeneratedTypes().fresh, true, 'run `npm run gen:schema`');
  });

  it('emits unions, optional and nullable fields, arrays, refs and doc comments', () => {
    const out = generateProjectTypes({
      title: 'Thing',
      description: 'A thing.',
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'tags'],
      properties: {
        kind: { $ref: '#/$defs/kind' },
        tags: { type: 'array', items: { type: 'string' } },
        note: { description: 'Free text.', type: ['string', 'null'] },
        size: { anyOf: [{ $ref: '#/$defs/size' }, { type: 'null' }] },
        parts: { type: 'array', items: { $ref: '#/$defs/part' } },
        modes: { type: 'array', items: { enum: ['a', 'b'] } },
      },
      $defs: {
        kind: { title: 'Kind', description: 'What it is.', enum: ['x', "it's"] },
        size: { type: 'integer', minimum: 1 },
        part: { title: 'Part', type: 'object', additionalProperties: false, required: ['n'], properties: { n: { type: 'number' } } },
      },
    });
    assert.match(out, /export type Kind = 'x' \| 'it\\'s';/);
    assert.match(out, /\/\*\* What it is\. \*\/\nexport type Kind/);
    assert.match(out, /export interface Part \{\n {2}n: number;\n\}/);
    assert.match(out, /export interface Thing \{/);
    assert.match(out, / {2}kind: Kind;/);
    assert.match(out, / {2}tags: string\[\];/);
    assert.match(out, /\/\*\* Free text\. \*\/\n {2}note\?: string \| null;/);
    assert.match(out, / {2}size\?: number \| null;/, 'an untitled def is inlined');
    assert.match(out, / {2}parts\?: Part\[\];/);
    assert.match(out, / {2}modes\?: \('a' \| 'b'\)\[\];/);
  });

  it('refuses a keyword it cannot turn into a type, rather than skipping it', () => {
    const schema = { title: 'T', type: 'object', additionalProperties: false, properties: { a: { type: 'string', not: { const: 'x' } } } };
    assert.throws(() => generateProjectTypes(schema), /unsupported JSON Schema keyword "not"/);
  });

  it('refuses an object schema that would accept unknown fields', () => {
    assert.throws(() => generateProjectTypes({ title: 'T', type: 'object', properties: {} }), /additionalProperties: false/);
  });

  it('refuses an unresolvable $ref and a required field with no definition', () => {
    const base = { title: 'T', type: 'object', additionalProperties: false };
    assert.throws(() => generateProjectTypes({ ...base, properties: { a: { $ref: '#/$defs/nope' } } }), /cannot resolve \$ref/);
    assert.throws(() => generateProjectTypes({ ...base, required: ['a'], properties: {} }), /"a" is required but has no property definition/);
  });

  it('the schema declares exactly the categories CATEGORIES has', async () => {
    const { CATEGORIES } = await import('../src/constants.ts');
    assert.deepEqual([...readProjectSchema().$defs.category.enum].sort(), Object.keys(CATEGORIES).sort());
  });
});

describe('catalog validation: the real catalog', () => {
  it('passes the schema and every rule, including the files it references', () => {
    assert.deepEqual(validateCatalog(projects, { publicDir: PUBLIC_DIR }), []);
  });

  it('assertValidCatalog throws one error that lists every problem', () => {
    const catalog = [entry({ id: 1, status: 'nope' }), entry({ id: 2, title: 'B', year: 1900 })];
    assert.throws(
      () => assertValidCatalog(catalog),
      (error) => error instanceof CatalogValidationError && error.problems.length === 2 && /2 problems/.test(error.message),
    );
  });
});

describe('catalog validation: shape (schema)', () => {
  it('accepts a minimal entry and null for every nullable field', () => {
    assert.equal(problemsFor({}), '');
    assert.equal(problemsFor({ healthOverride: null, testUrl: null, orbit: null }), '');
  });

  it('rejects an empty or non-array catalog', () => {
    assert.match(validateCatalog([]).join(), /non-empty array/);
    assert.match(validateCatalog({}).join(), /non-empty array/);
  });

  it('names a misspelt field instead of ignoring it', () => {
    assert.match(problemsFor({ tehcUrl: 'x' }), /tehcUrl is not a known field/);
  });

  it('names a missing required field', () => {
    const { title: _title, ...without } = entry();
    assert.match(validateCatalog([without]).join(), /title is required/);
  });

  it('reports problems from every entry in one pass, labelled by title and id', () => {
    const problems = validateCatalog([entry({ id: 1, status: 'x' }), entry({ id: 2, title: 'Second', accent: 'red' })]);
    assert.equal(problems.length, 2);
    assert.match(problems[0], /^Project "App" \(id 1\): status must be one of/);
    assert.match(problems[1], /^Project "Second" \(id 2\): accent is malformed/);
  });

  it('rejects statuses outside the vocabulary and accepts every real one', () => {
    for (const status of ['live', 'beta', 'test-only', 'wip', 'archived']) assert.equal(problemsFor({ status }), '', status);
    assert.match(problemsFor({ status: 'testing' }), /status must be one of live, beta, test-only, archived, wip \(got "testing"\)/);
  });

  it('rank must be a positive integer', () => {
    assert.equal(problemsFor({ rank: 3 }), '');
    for (const rank of [0, -1, 1.5]) assert.match(problemsFor({ rank }), /rank/, String(rank));
  });

  it('changelog may be null or text, but not blank', () => {
    assert.equal(problemsFor({ changelog: '2026-08-12 · Valid' }), '');
    assert.match(problemsFor({ changelog: '   ' }), /changelog is malformed/);
    assert.match(problemsFor({ changelog: '' }), /changelog is malformed/);
  });

  it('year, accent, urls and image paths are constrained', () => {
    assert.match(problemsFor({ year: 1999 }), /year must be >= 2000/);
    assert.match(problemsFor({ accent: '#12345' }), /accent is malformed/);
    assert.match(problemsFor({ url: 'ftp://x' }), /url is malformed/);
    assert.match(problemsFor({ repo: 'github.com/x/y' }), /repo is malformed/);
    for (const image of ['/pixel.jpg', '/../pixel.png', '/nested/pixel.png', 'pixel.png', 'https://x.test/a.png']) {
      assert.match(problemsFor({ image }), /image is malformed/, image);
    }
    assert.equal(problemsFor({ image: '/pixel.png' }, undefined), '');
  });

  it('tags and tech must be non-empty lists of non-empty strings', () => {
    assert.match(problemsFor({ tags: [] }), /tags must NOT have fewer than 1 items/);
    assert.match(problemsFor({ tags: ['Game', 'Game'] }), /tags lists the same value more than once/);
    assert.match(problemsFor({ tech: [''] }), /tech\[0\]/);
  });

  it('an invalid nullable field reports the useful error, not the anyOf noise', () => {
    const out = problemsFor({ healthOverride: 'sleepy' });
    assert.match(out, /healthOverride must be one of live, degraded, unknown/);
    assert.doesNotMatch(out, /anyOf|must be null/);
  });
});

describe('catalog validation: rules', () => {
  const two = (a, b) => validateCatalog([entry({ id: 1, title: 'A', ...a }), entry({ id: 2, title: 'B', ...b })]).join('\n');

  it('accepts a catalog with no ranks, and with distinct ranks', () => {
    assert.equal(two({}, {}), '');
    assert.equal(two({ rank: 1 }, { rank: 2 }), '');
  });

  it('rejects two projects sharing a rank, naming the holder', () => {
    assert.match(two({ rank: 3 }, { rank: 3 }), /Project "B" \(id 2\): rank 3 is already held by "A"/);
  });

  it('rejects a duplicate id', () => {
    assert.match(validateCatalog([entry({ title: 'A' }), entry({ title: 'B' })]).join(), /duplicate id \(also "A"\)/);
  });

  it('rejects tags that CATEGORIES does not declare', () => {
    assert.match(problemsFor({ tags: ['Game', 'Nope'] }), /tag "Nope" is not declared in CATEGORIES/);
  });

  it('rejects relatedIds that point at nothing, or at the project itself', () => {
    assert.match(problemsFor({ relatedIds: [99] }), /relatedIds references unknown id 99/);
    assert.match(problemsFor({ relatedIds: [1] }), /cannot reference itself/);
    assert.equal(two({ relatedIds: [2] }, { relatedIds: [1] }), '');
  });

  it('enforces the embed host policy', () => {
    assert.equal(problemsFor({ embedUrl: 'https://go.1ink.us/app/' }), '');
    assert.match(problemsFor({ embedUrl: 'https://projectm.1ink.us' }), /embedUrl .* is not on an embed-allowlisted host/);
    assert.match(problemsFor({ embedUrl: 'https://evil.example/' }), /not on an embed-allowlisted host/);
  });

  it('testUrl must differ from url', () => {
    assert.match(problemsFor({ testUrl: 'https://example.com/app' }), /testUrl must differ from url/);
  });

  it('orbit shape comes from the schema; ranges and physics from validateOrbit', () => {
    const elements = { epoch: '2026-01-01T00:00:00Z', meanMotionRevPerDay: 15.5, eccentricity: 0.001, inclinationDeg: 51.6, raanDeg: 10, argPerigeeDeg: 20, meanAnomalyDeg: 30 };
    assert.equal(problemsFor({ orbit: { elements } }), '');
    assert.match(problemsFor({ orbit: { elements: { ...elements, eccentricity: 2 } } }), /orbit\.elements\.eccentricity must be in \[0, 1\)/);
    assert.match(problemsFor({ orbit: { elements: { ...elements, semiMajorAxisKm: 7000 } } }), /exactly one of meanMotionRevPerDay \/ semiMajorAxisKm/);
    assert.match(problemsFor({ orbit: { tle: 42 } }), /orbit\.tle must be string/);
    assert.match(problemsFor({ orbit: { bogus: 1 } }), /orbit\.bogus is not a known field/);
    assert.match(problemsFor({ orbit: {} }), /exactly one of tle \/ elements/);
  });

  it('rules are skipped for entries that fail the schema, then surface once fixed', () => {
    const broken = validateCatalog([entry({ id: 1, status: 'x', tags: ['Nope'] })]);
    assert.equal(broken.length, 1, 'only the shape problem is reported first');
    assert.match(validateCatalog([entry({ id: 1, tags: ['Nope'] })]).join(), /tag "Nope"/);
  });
});

describe('share-page slugs', () => {
  it('slugifies titles to lower-case ASCII with single hyphens', () => {
    assert.equal(slugify('Fluid Experiment 2'), 'fluid-experiment-2');
    assert.equal(slugify('noahcohn.com'), 'noahcohn-com');
    assert.equal(slugify('  Café  Crème! '), 'cafe-creme');
    assert.equal(slugify('UI Components'), 'ui-components');
    assert.equal(slugify('★ ☆'), '');
  });

  it('an explicit slug wins over the title', () => {
    assert.equal(projectSlug({ title: 'Renamed Thing', slug: 'old-name' }), 'old-name');
    assert.equal(projectSlug({ title: 'Plain' }), 'plain');
  });

  it('rejects a malformed explicit slug', () => {
    for (const slug of ['Has Caps', 'trailing-', '-leading', 'a--b', 'under_score', '']) {
      assert.match(problemsFor({ slug }), /slug is malformed/, JSON.stringify(slug));
    }
  });

  it('two projects that slugify the same collide, and an explicit slug resolves it', () => {
    const clash = validateCatalog([entry({ id: 1, title: 'Fluid Lab' }), entry({ id: 2, title: 'fluid  lab' })]).join();
    assert.match(clash, /share-page slug "fluid-lab" is already used by "Fluid Lab"/);
    assert.deepEqual(validateCatalog([entry({ id: 1, title: 'Fluid Lab' }), entry({ id: 2, title: 'fluid  lab', slug: 'fluid-lab-2' })]), []);
  });

  it('a title with nothing sluggable needs an explicit slug', () => {
    assert.match(problemsFor({ title: '★★' }), /no letters or digits to build a share-page slug/);
    assert.equal(problemsFor({ title: '★★', slug: 'stars' }), '');
  });

  it('every catalog project has a distinct slug', () => {
    const slugs = projects.map(projectSlug);
    assert.equal(new Set(slugs).size, slugs.length);
  });
});

describe('media fields: gallery and video', () => {
  const gallery = [{ image: '/shot-one.png', alt: 'The mixer view' }, { image: '/shot-two.png', alt: 'Pattern editor', caption: 'Step sequencer' }];
  const video = { src: '/videos/demo.webm', label: 'The mixer in motion' };

  it('accepts a gallery and a video', () => {
    assert.equal(problemsFor({ gallery, video }), '');
    assert.equal(problemsFor({ video: { ...video, poster: '/shot-one.png' } }), '');
  });

  it('gallery needs 1-12 items, each with an image and alt text', () => {
    assert.match(problemsFor({ gallery: [] }), /gallery must NOT have fewer than 1 items/);
    assert.match(problemsFor({ gallery: Array.from({ length: 13 }, () => gallery[0]) }), /gallery must NOT have more than 12 items/);
    assert.match(problemsFor({ gallery: [{ image: '/a.png' }] }), /gallery\[0\]\.alt is required/);
    assert.match(problemsFor({ gallery: [{ image: '/a.png', alt: '' }] }), /gallery\[0\]\.alt must NOT have fewer than 1 characters/);
    assert.match(problemsFor({ gallery: [{ image: '/a.jpg', alt: 'x' }] }), /gallery\[0\]\.image is malformed/);
    assert.match(problemsFor({ gallery: [{ image: '/a.png', alt: 'x', size: 1 }] }), /gallery\[0\]\.size is not a known field/);
  });

  it('video must be a WebM under /videos/ with a text alternative', () => {
    for (const src of ['/videos/demo.mp4', '/demo.webm', '/videos/../demo.webm', 'https://x.test/demo.webm', '/videos/sub/demo.webm']) {
      assert.match(problemsFor({ video: { ...video, src } }), /video\.src is malformed/, src);
    }
    assert.match(problemsFor({ video: { src: video.src } }), /video\.label is required/);
  });

  describe('files on disk', () => {
    let publicDir;
    const touch = (urlPath, bytes = 1) => {
      const file = path.join(publicDir, urlPath);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, Buffer.alloc(bytes));
    };
    const touchImage = (image) => [...projectImagePaths(image), projectOgImagePath(image)].forEach((p) => touch(p));

    before(() => { publicDir = mkdtempSync(path.join(tmpdir(), 'catalog-public-')); });
    after(() => { rmSync(publicDir, { recursive: true, force: true }); });

    it('flags a project image whose derived variants are missing, and passes once they exist', () => {
      assert.match(problemsFor({ image: '/ghost.png' }, { publicDir }), /\/images\/projects\/ghost-400\.avif is missing/);
      assert.match(problemsFor({ image: '/ghost.png' }, { publicDir }), /\/images\/og\/ghost\.jpg is missing/);
      touchImage('/ghost.png');
      assert.equal(problemsFor({ image: '/ghost.png' }, { publicDir }), '');
    });

    it('flags a gallery image with no variants, pointing at the item', () => {
      assert.match(problemsFor({ gallery: [{ image: '/nope.png', alt: 'x' }] }, { publicDir }), /gallery\[0\]: \/images\/projects\/nope-1200\.webp is missing/);
    });

    it('flags a missing video file, an oversized one, and passes a small one', () => {
      assert.match(problemsFor({ video: { ...video, poster: '/ghost.png' } }, { publicDir }), /video\.src \/videos\/demo\.webm is missing/);
      touch('/videos/demo.webm', MAX_VIDEO_BYTES + 1);
      assert.match(problemsFor({ video: { ...video, poster: '/ghost.png' } }, { publicDir }), /video\.src \/videos\/demo\.webm is 3\.0 MB; keep looping clips under 3 MB/);
      touch('/videos/demo.webm', 1024);
      assert.equal(problemsFor({ video: { ...video, poster: '/ghost.png' } }, { publicDir }), '');
    });

    it('a video with neither a poster nor a project image has nothing to show before it plays', () => {
      assert.match(problemsFor({ image: null, video }, { publicDir }), /video has no poster and the project has no image/);
      assert.equal(problemsFor({ image: '/ghost.png', video }, { publicDir }), '');
    });

    it('a poster needs its own image variants', () => {
      assert.match(problemsFor({ video: { ...video, poster: '/missing-poster.png' } }, { publicDir }), /video\.poster: \/images\/projects\/missing-poster-800\.avif is missing/);
    });
  });
});
