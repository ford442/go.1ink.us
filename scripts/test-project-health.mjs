import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { parseLastModified, probeUrl } from './check-project-health.mjs';
import { getProjectDeployedAt, resolveProjectConnectivity } from '../src/lib/projectConnectivity.ts';

const NOW = Date.parse('2026-12-14T12:00:00Z');

describe('parseLastModified', () => {
  it('turns an HTTP date into a UTC calendar date', () => {
    assert.equal(parseLastModified('Mon, 07 Sep 2026 07:22:43 GMT', NOW), '2026-09-07');
  });

  it('is null for missing, blank, or unparseable values', () => {
    assert.equal(parseLastModified(null, NOW), null);
    assert.equal(parseLastModified(undefined, NOW), null);
    assert.equal(parseLastModified('   ', NOW), null);
    assert.equal(parseLastModified('last tuesday', NOW), null);
  });

  it('rejects epoch-0 placeholders that dynamic hosts send', () => {
    assert.equal(parseLastModified('Thu, 01 Jan 1970 00:00:00 GMT', NOW), null);
  });

  it('rejects dates in the future beyond a day of clock skew, but tolerates less', () => {
    assert.equal(parseLastModified('Wed, 30 Dec 2026 00:00:00 GMT', NOW), null);
    assert.equal(parseLastModified('Mon, 14 Dec 2026 18:00:00 GMT', NOW), '2026-12-14');
  });
});

describe('probeUrl', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  const stub = (handler) => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
      calls.push(init.method);
      return handler(init.method);
    };
    return calls;
  };
  const reply = (status, headers = {}) => new Response(null, { status, headers });

  it('records health, status and the deploy date for a live page', async () => {
    stub(() => reply(200, { 'last-modified': 'Mon, 07 Sep 2026 07:22:43 GMT' }));
    const record = await probeUrl('https://example.test/');
    assert.equal(record.health, 'live');
    assert.equal(record.httpStatus, 200);
    assert.equal(record.lastModified, '2026-09-07');
    assert.equal(record.error, null);
  });

  it('has no deploy date when the server sends no Last-Modified', async () => {
    stub(() => reply(200));
    assert.equal((await probeUrl('https://example.test/')).lastModified, null);
  });

  it('does not trust Last-Modified from an error page', async () => {
    stub(() => reply(404, { 'last-modified': 'Mon, 07 Sep 2026 07:22:43 GMT' }));
    const record = await probeUrl('https://example.test/');
    assert.equal(record.health, 'degraded');
    assert.equal(record.lastModified, null);
  });

  it('falls back to GET when HEAD is not allowed and keeps the GET headers', async () => {
    const calls = stub((method) => (method === 'HEAD'
      ? reply(405)
      : reply(200, { 'last-modified': 'Sat, 31 Oct 2026 00:54:24 GMT' })));
    const record = await probeUrl('https://example.test/');
    assert.deepEqual(calls, ['HEAD', 'GET']);
    assert.equal(record.health, 'live');
    assert.equal(record.lastModified, '2026-10-31');
  });

  it('retries with GET when HEAD throws', async () => {
    const calls = stub((method) => {
      if (method === 'HEAD') throw new Error('socket hang up');
      return reply(200);
    });
    assert.equal((await probeUrl('https://example.test/')).health, 'live');
    assert.deepEqual(calls, ['HEAD', 'GET']);
  });

  it('is unknown, with the error and no date, when both attempts fail', async () => {
    stub(() => { throw new Error('ENOTFOUND'); });
    const record = await probeUrl('https://example.test/');
    assert.equal(record.health, 'unknown');
    assert.equal(record.httpStatus, null);
    assert.equal(record.lastModified, null);
    assert.equal(record.error, 'ENOTFOUND');
  });
});

describe('deploy date resolution', () => {
  const records = {
    1: { health: 'live', httpStatus: 200, latencyMs: 90, checkedAt: '2026-12-14T00:00:00.000Z', lastModified: '2026-09-07' },
    2: { health: 'live', httpStatus: 200, latencyMs: 90, checkedAt: '2026-12-14T00:00:00.000Z' },
  };

  it('returns the probed Last-Modified', () => {
    assert.equal(getProjectDeployedAt({ id: 1, healthOverride: null }, records), '2026-09-07');
  });

  it('is null for a probe without a date and for an unprobed project', () => {
    assert.equal(getProjectDeployedAt({ id: 2, healthOverride: null }, records), null);
    assert.equal(getProjectDeployedAt({ id: 99, healthOverride: null }, records), null);
  });

  it('keeps the deploy date when a manual healthOverride replaces the health', () => {
    const resolved = resolveProjectConnectivity({ id: 1, healthOverride: 'degraded' }, records);
    assert.equal(resolved.health, 'degraded');
    assert.equal(resolved.source, 'override');
    assert.equal(resolved.lastModified, '2026-09-07');
  });
});
