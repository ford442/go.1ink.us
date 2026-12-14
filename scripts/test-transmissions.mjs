import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTransmissionDate,
  parseChangelog,
  deriveTransmissions,
  deriveRecentUpdates,
} from '../src/lib/transmissions.ts';
import { validateProjects, ProjectValidationError } from '../src/lib/validateProjects.ts';

describe('transmissions module', () => {
  describe('formatTransmissionDate', () => {
    it('formats YYYY-MM-DD into MMM DD, YYYY', () => {
      assert.equal(formatTransmissionDate('2026-08-16'), 'AUG 16, 2026');
      assert.equal(formatTransmissionDate('2026-01-05'), 'JAN 5, 2026');
    });

    it('formats YYYY-MM into MMM YYYY', () => {
      assert.equal(formatTransmissionDate('2026-08'), 'AUG 2026');
      assert.equal(formatTransmissionDate('2025-12'), 'DEC 2025');
    });

    it('returns raw year or string fallback for non-date patterns', () => {
      assert.equal(formatTransmissionDate('2024'), '2024');
      assert.equal(formatTransmissionDate('v1.0'), 'v1.0');
    });

    it('handles empty input gracefully', () => {
      assert.equal(formatTransmissionDate(''), '');
    });
  });

  describe('parseChangelog', () => {
    it('extracts date and summary with middle dot separator', () => {
      const result = parseChangelog('2026-08-12 · New level editor and asset pipeline.', 2023);
      assert.equal(result.date, '2026-08-12');
      assert.equal(result.formattedDate, 'AUG 12, 2026');
      assert.equal(result.summary, 'New level editor and asset pipeline.');
    });

    it('extracts date and summary with hyphen separator', () => {
      const result = parseChangelog('2026-07 - Web Audio synth engine rewrite.', 2024);
      assert.equal(result.date, '2026-07');
      assert.equal(result.formattedDate, 'JUL 2026');
      assert.equal(result.summary, 'Web Audio synth engine rewrite.');
    });

    it('falls back to default year when no date prefix is present', () => {
      const result = parseChangelog('Legacy changelog text without a date prefix.', 2023);
      assert.equal(result.date, '2023');
      assert.equal(result.formattedDate, '2023');
      assert.equal(result.summary, 'Legacy changelog text without a date prefix.');
    });
  });

  describe('deriveTransmissions', () => {
    const sampleProjects = [
      {
        id: 1,
        title: 'Project Alpha',
        description: 'First test project',
        url: 'https://example.com/1',
        image: '/img1.png',
        icon: '💎',
        tags: ['Game'],
        tech: ['Canvas'],
        featured: true,
        year: 2023,
        status: 'live',
        repo: null,
        embedUrl: null,
        accent: null,
        relatedIds: [],
        changelog: '2026-08-10 · Alpha major update with new levels.',
      },
      {
        id: 2,
        title: 'Project Beta',
        description: 'Second test project',
        url: 'https://example.com/2',
        image: '/img2.png',
        icon: '🎹',
        tags: ['Audio'],
        tech: ['React'],
        featured: false,
        year: 2024,
        status: 'live',
        repo: null,
        embedUrl: null,
        accent: null,
        relatedIds: [],
        changelog: null,
      },
      {
        id: 3,
        title: 'Project Gamma',
        description: 'Third test project',
        url: 'https://example.com/3',
        image: '/img3.png',
        icon: '🌈',
        tags: ['Graphics'],
        tech: ['WebGL'],
        featured: false,
        year: 2025,
        status: 'live',
        repo: null,
        embedUrl: null,
        accent: null,
        relatedIds: [],
        changelog: '2026-08-15 · Gamma latest shaders release.',
      },
    ];

    it('filters out projects with null or empty changelog', () => {
      const list = deriveTransmissions(sampleProjects);
      assert.equal(list.length, 2);
      assert.deepEqual(list.map((t) => t.projectId), [3, 1]);
    });

    it('sorts reverse-chronologically (newest date first)', () => {
      const list = deriveTransmissions(sampleProjects);
      assert.equal(list[0].projectId, 3);
      assert.equal(list[0].date, '2026-08-15');
      assert.equal(list[1].projectId, 1);
      assert.equal(list[1].date, '2026-08-10');
    });

    it('returns empty array when input is empty or invalid', () => {
      assert.deepEqual(deriveTransmissions([]), []);
    });
  });

  describe('deriveRecentUpdates', () => {
    const project = (id, changelog = null, year = 2024) => ({ id, title: `P${id}`, year, changelog });
    const deployDates = (map) => (p) => map[p.id] ?? null;

    it('orders by real deploy date, not by the changelog date', () => {
      const projects = [
        project(1, '2026-12-01 · Newest changelog'),   // changelog says December...
        project(2, '2026-01-01 · Oldest changelog'),   // ...but this one actually deployed last
      ];
      const result = deriveRecentUpdates(projects, deployDates({ 1: '2026-09-07T07:22:43.000Z', 2: '2026-11-20T10:00:00.000Z' }));
      assert.deepEqual(result.map((t) => t.projectId), [2, 1]);
      assert.equal(result[0].date, '2026-11-20');
      assert.equal(result[0].formattedDate, 'NOV 20, 2026');
    });

    it('keeps the changelog summary but shows the deploy date', () => {
      const [item] = deriveRecentUpdates([project(1, '2026-08-12 · Added levels.')], deployDates({ 1: '2026-09-07T07:22:43.000Z' }));
      assert.equal(item.summary, 'Added levels.');
      assert.equal(item.formattedDate, 'SEP 7, 2026');
    });

    it('lists a project with a deploy date but no changelog as "Deployed"', () => {
      const [item] = deriveRecentUpdates([project(3)], deployDates({ 3: '2026-10-31T00:54:24.000Z' }));
      assert.equal(item.summary, 'Deployed');
      assert.equal(item.raw, '');
    });

    it('falls back to the changelog date when no deploy date is known', () => {
      const [item] = deriveRecentUpdates([project(4, '2026-07-04 · Patch.')], deployDates({}));
      assert.equal(item.date, '2026-07-04');
      assert.equal(item.summary, 'Patch.');
    });

    it('omits projects with neither a deploy date nor a changelog', () => {
      assert.deepEqual(deriveRecentUpdates([project(5), project(6, '   ')], deployDates({})), []);
    });

    it('mixes dated and changelog-only entries on one timeline', () => {
      const projects = [project(1, '2026-10-01 · A'), project(2), project(3, '2026-08-01 · C')];
      const result = deriveRecentUpdates(projects, deployDates({ 2: '2026-09-15T00:00:00.000Z' }));
      assert.deepEqual(result.map((t) => t.projectId), [1, 2, 3]);
    });

    it('breaks date ties by highest project id and caps the list', () => {
      const projects = Array.from({ length: 12 }, (_, i) => project(i + 1));
      const sameDay = (p) => `2026-09-07T0${p.id % 10}:00:00.000Z`;
      const result = deriveRecentUpdates(projects, sameDay, 5);
      assert.equal(result.length, 5);
      assert.deepEqual(result.map((t) => t.projectId), [12, 11, 10, 9, 8]);
    });

    it('leaves deriveTransmissions (patch notes) on changelog dates only', () => {
      const [item] = deriveTransmissions([project(1, '2026-08-12 · Added levels.')]);
      assert.equal(item.date, '2026-08-12');
    });
  });

  describe('validateProjects with rank field', () => {
    const base = (overrides) => ({
      id: 1,
      title: 'App',
      description: 'Desc',
      url: 'https://example.com',
      image: '/1.png',
      icon: '💎',
      category: 'Games',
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

    it('accepts a catalog with no ranks at all', () => {
      assert.doesNotThrow(() => validateProjects([base({ id: 1 }), base({ id: 2 })]));
    });

    it('accepts distinct positive integer ranks', () => {
      assert.doesNotThrow(() => validateProjects([base({ id: 1, rank: 1 }), base({ id: 2, rank: 2 })]));
    });

    it('throws when two projects share a rank', () => {
      assert.throws(
        () => validateProjects([base({ id: 1, title: 'A', rank: 3 }), base({ id: 2, title: 'B', rank: 3 })]),
        ProjectValidationError,
      );
    });

    it('throws on a zero, negative or fractional rank', () => {
      for (const rank of [0, -1, 1.5]) {
        assert.throws(() => validateProjects([base({ rank })]), ProjectValidationError);
      }
    });
  });

  describe('validateProjects with changelog field', () => {
    it('accepts valid project catalog with null and string changelogs', () => {
      const valid = [
        {
          id: 1,
          title: 'App 1',
          description: 'Desc',
          url: 'https://example.com',
          image: '/1.png',
          icon: '💎',
          category: 'Games',
          tags: ['Game'],
          tech: ['JS'],
          featured: true,
          year: 2023,
          status: 'live',
          repo: null,
          embedUrl: null,
          accent: null,
          relatedIds: [],
          changelog: '2026-08-12 · Valid changelog',
        },
      ];
      assert.doesNotThrow(() => validateProjects(valid));
    });

    it('throws when changelog is empty string', () => {
      const invalid = [
        {
          id: 1,
          title: 'App 1',
          description: 'Desc',
          url: 'https://example.com',
          image: '/1.png',
          icon: '💎',
          category: 'Games',
          tags: ['Game'],
          tech: ['JS'],
          featured: true,
          year: 2023,
          status: 'live',
          repo: null,
          embedUrl: null,
          accent: null,
          relatedIds: [],
          changelog: '   ',
        },
      ];
      assert.throws(() => validateProjects(invalid), ProjectValidationError);
    });
  });
});
