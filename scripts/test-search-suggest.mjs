import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { scoreCatalog } from '../src/lib/search.ts';
import { buildVocabulary, closestWord, editDistance, suggestForQuery } from '../src/lib/searchSuggest.ts';
import projects from '../src/data/projects.json' with { type: 'json' };

const titles = (r) => r.related.map((x) => x.project.title);

describe('editDistance', () => {
  it('counts substitutions, insertions and adjacent transpositions as one edit', () => {
    assert.equal(editDistance('hyphon', 'hyphon', 2), 0);
    assert.equal(editDistance('hyphn', 'hyphon', 2), 1);
    assert.equal(editDistance('hyphno', 'hyphon', 2), 1);
    assert.equal(editDistance('tetrus', 'tetris', 2), 1);
  });
  it('bails out past the budget', () => assert.ok(editDistance('abcdef', 'uvwxyz', 1) > 1));
});

describe('closestWord', () => {
  const vocab = buildVocabulary(projects);
  it('corrects a typo within budget', () => assert.equal(closestWord('hyphn', vocab), 'hyphon'));
  it('corrects a half-typed word via prefix', () => assert.equal(closestWord('chromashfit', vocab), 'chromashift'));
  it('leaves short words and known words alone', () => {
    assert.equal(closestWord('xq', vocab), null);
    assert.equal(closestWord('hyphon', vocab), null);
  });
  it('does not invent corrections for unrelated words', () => assert.equal(closestWord('pachinball', vocab), null));
});

describe('suggestForQuery on the real catalog', () => {
  it('regression: xm, tags and tech are searchable by strict search', () => {
    assert.deepEqual(scoreCatalog('xm', projects).map((r) => r.item.title), ['XM Player']);
    assert.ok(scoreCatalog('libopenmpt', projects).length > 0);
  });
  it('maps yoga to relaxation/ambient projects', () => {
    assert.equal(scoreCatalog('yoga', projects).length, 0);
    const r = suggestForQuery('yoga', projects);
    assert.ok(titles(r).includes('Rain Chime'), titles(r).join());
    assert.match(r.related[0].reason, /yoga/);
  });
  it('maps pachinball to games', () => {
    const r = suggestForQuery('pachinball', projects);
    assert.ok(r.related.length > 0);
    assert.ok(r.related.every((x) => /pachinball/.test(x.reason)));
  });
  it('offers a corrected query for a typo', () => {
    const r = suggestForQuery('hyphn', projects);
    assert.equal(r.didYouMean, 'hyphon');
    assert.equal(titles(r)[0], 'Hyphon');
  });
  it('offers nothing for a blank or hopeless query', () => {
    assert.deepEqual(suggestForQuery('  ', projects), { didYouMean: null, related: [] });
    assert.deepEqual(suggestForQuery('qqqqzz', projects), { didYouMean: null, related: [] });
  });
  it('respects the limit', () => assert.ok(suggestForQuery('game', projects, 2).related.length <= 2));
});
