/**
 * "Nothing matched" recovery for the catalog search: synonyms, typo
 * correction, and ranked near-misses. Only the lazy `EmptyState` chunk imports
 * this, so it costs the entry bundle (which has no budget headroom) nothing.
 * The strict AND search in `./search` stays the source of truth for what the
 * grid shows; this only decides what to *suggest* once that comes up empty.
 */
import { scoreCatalog, type CatalogSearchable } from './search';

/**
 * Directional query-term -> related catalog vocabulary. Targets should be words
 * that actually occur in titles, tags, tech or descriptions, since they are
 * fed through `scoreCatalog`.
 */
export const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  xm: ['tracker', 'music', 'audio', 'chiptune', 'libopenmpt'],
  mod: ['tracker', 'music', 'audio'],
  tracker: ['music', 'audio', 'xm'],
  chiptune: ['music', 'audio', 'tracker'],
  midi: ['music', 'audio', 'daw'],
  synth: ['audio', 'music', 'daw'],
  yoga: ['relaxation', 'ambient', 'sound'],
  meditation: ['relaxation', 'ambient', 'sound'],
  calm: ['relaxation', 'ambient'],
  zen: ['relaxation', 'ambient'],
  pachinball: ['pinball', 'arcade', 'game'],
  pachinko: ['pinball', 'arcade', 'game'],
  pinball: ['arcade', 'game'],
  arcade: ['game', 'fun'],
  puzzle: ['game', 'tetris'],
  shader: ['glsl', 'webgl', 'graphics'],
  shaders: ['glsl', 'webgl', 'graphics'],
  '3d': ['webgl', 'three.js', 'graphics'],
  gpu: ['webgpu', 'webgl'],
  wasm: ['webassembly', 'emscripten'],
  chart: ['visualization', 'data', 'd3.js'],
  graph: ['visualization', 'data', 'd3.js'],
  map: ['maps', 'streetview', 'exploration'],
  weather: ['clock', 'utility'],
  ui: ['components', 'design'],
  css: ['css3', 'tailwind css', 'design'],
  video: ['graphics', 'shaders'],
  paint: ['art', 'interactive', 'toy'],
};

/** Edit-distance budget by term length: short words get no slack. */
function maxTypos(length: number): number {
  return length <= 3 ? 0 : length <= 6 ? 1 : 2;
}

/**
 * Optimal-string-alignment distance (Levenshtein + adjacent transposition, so
 * "pahcinko" is one edit away), with an early exit once every cell in a row
 * exceeds `max`.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2]! + 1);
      row[j] = d;
      if (d < rowMin) rowMin = d;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = row;
  }
  return prev[b.length]!;
}

type SuggestProject = CatalogSearchable & { id: number; icon?: string };

/** Lower-cased words from titles, tags and tech: what a typo gets corrected *to*. */
export function buildVocabulary(projects: readonly SuggestProject[]): string[] {
  const words = new Set<string>();
  for (const p of projects) {
    for (const field of [p.title, ...(p.tags ?? []), ...(p.tech ?? [])]) {
      const lower = field.toLowerCase();
      words.add(lower);
      for (const word of lower.split(/[^a-z0-9.+#]+/)) if (word.length > 1) words.add(word);
    }
  }
  return [...words];
}

/** Closest vocabulary word to `term` within the typo budget (ties: shorter wins), or null. */
export function closestWord(term: string, vocabulary: readonly string[]): string | null {
  const budget = maxTypos(term.length);
  if (budget === 0) return null;
  let best: string | null = null;
  let bestDistance = budget + 1;
  for (const word of vocabulary) {
    if (word === term) return null;
    // Also compare against a same-length prefix so a half-typed word ("pachinb") still corrects.
    const distance = Math.min(
      editDistance(term, word, budget),
      word.length > term.length ? editDistance(term, word.slice(0, term.length), budget) + 1 : Infinity,
    );
    if (distance < bestDistance || (distance === bestDistance && best !== null && word.length < best.length)) {
      best = word;
      bestDistance = distance;
    }
  }
  return bestDistance <= budget ? best : null;
}

export interface RelatedProject<T> {
  project: T;
  /** Human-readable why, e.g. `"yoga" ≈ "relaxation"`. */
  reason: string;
}

export interface QuerySuggestions<T> {
  /** A corrected query that matches at least one project, or null. */
  didYouMean: string | null;
  related: RelatedProject<T>[];
}

const WEIGHT_EXACT = 1;
const WEIGHT_CORRECTED = 0.8;
const WEIGHT_SYNONYM = 0.6;

export function suggestForQuery<T extends SuggestProject>(query: string, projects: readonly T[], limit = 4): QuerySuggestions<T> {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return { didYouMean: null, related: [] };

  const vocabulary = buildVocabulary(projects);
  const pool = projects as T[];
  const scored = new Map<number, { project: T; score: number; reason: string; weight: number }>();

  const credit = (candidate: string, weight: number, reason: string) => {
    for (const { item, score } of scoreCatalog(candidate, pool)) {
      const value = weight * score;
      const existing = scored.get(item.id);
      // Evidence from several terms adds up; the reason shown is the strongest single link.
      scored.set(item.id, {
        project: item,
        score: (existing?.score ?? 0) + value,
        reason: !existing || weight > existing.weight ? reason : existing.reason,
        weight: Math.max(weight, existing?.weight ?? 0),
      });
    }
  };

  const corrected: string[] = [];
  let anyCorrection = false;
  for (const term of terms) {
    credit(term, WEIGHT_EXACT, `matches "${term}"`);
    for (const synonym of SYNONYMS[term] ?? []) credit(synonym, WEIGHT_SYNONYM, `"${term}" ≈ "${synonym}"`);
    const fix = scoreCatalog(term, pool).length === 0 ? closestWord(term, vocabulary) : null;
    if (fix) {
      credit(fix, WEIGHT_CORRECTED, `"${term}" ~ "${fix}"`);
      anyCorrection = true;
    }
    corrected.push(fix ?? term);
  }

  const correctedQuery = corrected.join(' ');
  const didYouMean = anyCorrection && scoreCatalog(correctedQuery, pool).length > 0 ? correctedQuery : null;

  const related = [...scored.values()]
    .sort((a, b) => b.score - a.score || a.project.title.localeCompare(b.project.title))
    .slice(0, limit)
    .map(({ project, reason }) => ({ project, reason }));

  return { didYouMean, related };
}
