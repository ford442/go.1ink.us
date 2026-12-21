import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  OC_MAX_BATCH,
  OC_RESULT,
  OC_STATE_DOUBLES,
  OC_TLE_LINE_BYTES,
  ORBIT_CORE_ABI_VERSION,
  REQUIRED_ORBIT_CORE_FUNCTIONS,
} from '../src/lib/orbitCore/orbitCoreAbi.ts';
import { createOrbitCore, instantiateOrbitCore, loadOrbitCore } from '../src/lib/orbitCore/loadOrbitCore.ts';
import { ensureOrbitCore, getLoadedOrbitCore, orbitCoreWithin, resetOrbitCoreForTests, subscribeOrbitCore } from '../src/lib/orbitCore/orbitCoreStore.ts';
import { keplerianPropagator, sampleStates } from '../src/ground/propagator.ts';
import { parseTle, tleToElements } from '../src/ground/tle.ts';
import { magnitude } from '../src/ground/geodesy.ts';

// Runs the *prebuilt* src/lib/orbitCore/orbit-core.wasm (no Emscripten
// needed) through the same adapter the app uses. Covers: ABI drift between
// orbit_core.h, CMakeLists.txt and orbitCoreAbi.ts; the full SGP4/SDP4
// verification set of Vallado et al. (AIAA 2006-6753: SGP4-VER.TLE against
// tcppver.out, see packages/orbit-core/NOTICE); the batch API; and the
// loader's fallbacks. If the C++ changes, rebuild with `npm run build:wasm`
// before running this.

const ROOT = join(import.meta.dirname, '..');
const PACKAGE = join(ROOT, 'packages/orbit-core');
const WASM_BYTES = readFileSync(join(ROOT, 'src/lib/orbitCore/orbit-core.wasm'));
const HEADER = readFileSync(join(PACKAGE, 'include/orbit_core.h'), 'utf8');
const CMAKE = readFileSync(join(PACKAGE, 'CMakeLists.txt'), 'utf8');
const VERIFY_TLE = readFileSync(join(PACKAGE, 'test/SGP4-VER.TLE'), 'utf8');
const VERIFY_OUT = readFileSync(join(PACKAGE, 'test/tcppver.out'), 'utf8');

// tcppver.out prints km to 8 decimals and km/s to 9; this is the tolerance
// python-sgp4 holds its own port to against the same file.
const TOLERANCE = 2e-7;

// ISS reference set (checksums valid).
const ISS = [
  '1 25544U 98067A   08264.51782528 -.00002182  00000-0 -11606-4 0  2927',
  '2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537',
];

function headerDefine(name) {
  const match = new RegExp(`#define\\s+${name}\\s+\\(?(-?\\d+)u?\\)?`).exec(HEADER);
  assert.ok(match, `orbit_core.h defines ${name}`);
  return Number(match[1]);
}

let corePromise;
const core = () => (corePromise ??= instantiateOrbitCore(WASM_BYTES));

/** SGP4-VER.TLE → [{ satnum, line1, line2, start, stop, step }]. */
function verificationCases() {
  const lines = VERIFY_TLE.split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  const cases = [];
  for (let i = 0; i < lines.length; i += 2) {
    const line1 = lines[i];
    const line2 = lines[i + 1];
    assert.ok(line1.startsWith('1 ') && line2.startsWith('2 '), `TLE pair at ${i}`);
    const [start, stop, step] = line2.slice(69).trim().split(/\s+/).map(Number);
    cases.push({ satnum: Number(line1.slice(2, 7)), line1: line1.slice(0, 69), line2: line2.slice(0, 69), start, stop, step });
  }
  return cases;
}

/** tcppver.out → [{ satnum, rows: [[t, x, y, z, vx, vy, vz], …] }]. */
function verificationOutput() {
  const blocks = [];
  for (const line of VERIFY_OUT.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const header = /^\s*(\d+) xx$/.exec(line);
    if (header) {
      blocks.push({ satnum: Number(header[1]), rows: [] });
      continue;
    }
    blocks.at(-1).rows.push(line.trim().split(/\s+/).slice(0, 7).map(Number));
  }
  return blocks;
}

/**
 * The reference driver (testcpp.cpp, verification mode): a state at t = 0,
 * then from `start` in `step`s, clamping the last step to `stop`, stopping at
 * the first error. A failure at t = 0 prints the previous satellite's state
 * again (stale output buffers), which we reproduce with `previous`.
 */
function referenceRun(sat, { start, stop, step }, previous) {
  const rows = [];
  const errors = [];
  const first = sat.propagateMinutes(0);
  if (first.code !== OC_RESULT.OK) {
    errors.push(first.code);
    rows.push([0, ...previous]);
    return { rows, errors, last: previous };
  }
  const flat = (t, state) => [t, state.position.x, state.position.y, state.position.z, state.velocityKmS.x, state.velocityKmS.y, state.velocityKmS.z];
  rows.push(flat(0, first.state));
  let last = rows[0].slice(1);
  let t = start;
  if (Math.abs(t) > 1e-8) t -= step;
  while (t < stop) {
    t += step;
    if (t > stop) t = stop;
    const result = sat.propagateMinutes(t);
    if (result.code !== OC_RESULT.OK) {
      errors.push(result.code);
      break;
    }
    const row = flat(t, result.state);
    rows.push(row);
    last = row.slice(1);
  }
  return { rows, errors, last };
}

describe('orbit core: ABI', () => {
  it('orbitCoreAbi.ts mirrors orbit_core.h', () => {
    assert.equal(ORBIT_CORE_ABI_VERSION, headerDefine('OC_ABI_VERSION'));
    assert.equal(OC_TLE_LINE_BYTES, headerDefine('OC_TLE_LINE_BYTES'));
    assert.equal(OC_STATE_DOUBLES, headerDefine('OC_STATE_DOUBLES'));
    assert.equal(OC_MAX_BATCH, headerDefine('OC_MAX_BATCH'));
    assert.equal(OC_RESULT.OK, headerDefine('OC_OK'));
    for (const [name, value] of Object.entries(OC_RESULT)) {
      if (name === 'OK') continue;
      assert.equal(value, headerDefine(`OC_ERR_${name}`), name);
    }
  });

  it('declares every required function in the header', () => {
    for (const name of REQUIRED_ORBIT_CORE_FUNCTIONS) {
      assert.match(HEADER, new RegExp(`OC_API\\s+[\\w\\s*]+\\b${name}\\(`), name);
    }
  });

  it('CMake exports exactly the functions the adapter requires', () => {
    const block = /set\(ORBIT_CORE_EXPORTS([\s\S]*?)\)/.exec(CMAKE);
    assert.ok(block, 'ORBIT_CORE_EXPORTS in CMakeLists.txt');
    const exported = block[1].split(/\s+/).filter(Boolean).map((name) => name.replace(/^_/, '')).sort();
    assert.deepEqual(exported, [...REQUIRED_ORBIT_CORE_FUNCTIONS].sort());
  });

  it('the committed binary exports them, plus memory, and imports only the memory-growth hook', () => {
    const module = new WebAssembly.Module(WASM_BYTES);
    const exports = new Set(WebAssembly.Module.exports(module).map((entry) => entry.name));
    for (const name of REQUIRED_ORBIT_CORE_FUNCTIONS) assert.ok(exports.has(name), name);
    assert.ok(exports.has('memory'));
    assert.deepEqual(
      WebAssembly.Module.imports(module).map((entry) => `${entry.module}.${entry.name}`),
      ['env.emscripten_notify_memory_growth'],
    );
  });
});

describe('orbit core: Vallado SGP4 verification (SGP4-VER.TLE vs tcppver.out)', () => {
  it('reproduces every state, satellite and error of the reference run', async () => {
    const orbit = await core();
    const cases = verificationCases();
    const expected = verificationOutput();
    assert.equal(cases.length, 33);
    assert.equal(expected.length, cases.length);

    const errors = [];
    let previous = [0, 0, 0, 0, 0, 0];
    let compared = 0;
    let worst = 0;
    for (const [index, testCase] of cases.entries()) {
      const block = expected[index];
      assert.equal(block.satnum, testCase.satnum, `case ${index}`);
      const sat = orbit.satellite(testCase.line1, testCase.line2);
      assert.ok(sat, `satellite ${testCase.satnum} parses`);
      const run = referenceRun(sat, testCase, previous);
      errors.push(...run.errors);
      previous = run.last;

      assert.equal(run.rows.length, block.rows.length, `row count for ${testCase.satnum}`);
      for (const [r, row] of run.rows.entries()) {
        const want = block.rows[r];
        assert.ok(Math.abs(row[0] - want[0]) < 1e-6, `${testCase.satnum} time ${row[0]} vs ${want[0]}`);
        for (let k = 1; k < 7; k += 1) {
          const diff = Math.abs(row[k] - want[k]);
          worst = Math.max(worst, diff);
          assert.ok(diff < TOLERANCE, `${testCase.satnum} t=${want[0]} field ${k}: ${row[k]} vs ${want[k]}`);
        }
        compared += 1;
      }
    }
    // 33 satellites, 667 state lines; the error sequence is the one the
    // reference run reports: 2× mean eccentricity, 2× decayed, semi-latus
    // rectum, perturbed eccentricity at epoch (33334), decayed.
    assert.equal(compared, 667);
    assert.deepEqual(errors, [1, 1, 6, 6, 4, 3, 6]);
    assert.ok(worst < TOLERANCE, `worst difference ${worst}`);
  });

  it('flags the deep-space (SDP4) cases by period', async () => {
    const orbit = await core();
    const byNum = new Map(verificationCases().map((c) => [c.satnum, c]));
    const deep = (n) => orbit.satellite(byNum.get(n).line1, byNum.get(n).line2).deepSpace;
    assert.equal(deep(5), false); // 10.8 rev/day
    assert.equal(deep(6251), false);
    assert.equal(deep(8195), true); // Molniya, 12 h resonance
    assert.equal(deep(28626), true); // geosynchronous
  });

  it('gives the same answer whatever order the deep-space integrator is driven in', async () => {
    const orbit = await core();
    const molniya = verificationCases().find((c) => c.satnum === 8195);
    const sat = orbit.satellite(molniya.line1, molniya.line2);
    const forward = [0, 720, 1440, 2880].map((t) => sat.propagateMinutes(t).state);
    const backward = [2880, 1440, -720, 720, 0].map((t) => sat.propagateMinutes(t).state);
    assert.deepEqual(backward[0], forward[3]);
    assert.deepEqual(backward[1], forward[2]);
    assert.deepEqual(backward[3], forward[1]);
    assert.deepEqual(backward[4], forward[0]);
  });
});

describe('orbit core: adapter', () => {
  it('reports the TLE epoch the JS TLE parser reads, without its whole-ms truncation', async () => {
    const sat = (await core()).satellite(...ISS);
    const jsEpoch = parseTle(...ISS).epoch.getTime(); // a Date holds whole milliseconds
    assert.ok(sat.epochMs - jsEpoch >= 0 && sat.epochMs - jsEpoch < 1, `${sat.epochMs} vs ${jsEpoch}`);
  });

  it('memoizes satellites per TLE and rejects lines it cannot read', async () => {
    const orbit = await core();
    assert.equal(orbit.satellite(...ISS), orbit.satellite(...ISS));
    assert.equal(orbit.satellite(`  ${ISS[0]}  `, ISS[1]) !== null, true, 'surrounding blanks are trimmed');
    assert.equal(orbit.satellite('1 garbage', ISS[1]), null);
    assert.equal(orbit.satellite(ISS[0], ISS[1].replace('51.6416', '51.6x16')), null);
    assert.equal(orbit.satellite(ISS[0], ISS[1].replace('2 25544 ', '2 25544\u00a0')), null, 'non-ASCII');
    assert.equal(orbit.satellite(ISS[0] + ' '.repeat(OC_TLE_LINE_BYTES), ISS[1]) !== null, true, 'trailing blanks trimmed');
    assert.equal(orbit.satellite(ISS[0] + 'x'.repeat(OC_TLE_LINE_BYTES), ISS[1]), null, 'over-long line');
  });

  it('propagateMany is bit-identical to single calls and NaN-free', async () => {
    const sat = (await core()).satellite(...ISS);
    const batch = sat.propagateManyMinutes(-30, 7.5, 50);
    assert.equal(batch.length, 50);
    for (const [i, state] of batch.entries()) {
      assert.deepEqual(state, sat.propagateMinutes(-30 + i * 7.5).state, `sample ${i}`);
    }
  });

  it('chunks batches larger than the output buffer', async () => {
    const sat = (await core()).satellite(...ISS);
    const count = OC_MAX_BATCH + 37;
    const batch = sat.propagateManyMinutes(0, 1, count);
    assert.equal(batch.length, count);
    assert.deepEqual(batch[OC_MAX_BATCH + 36], sat.propagateMinutes(OC_MAX_BATCH + 36).state);
  });

  it('returns null for samples the model rejects, and keeps the rest', async () => {
    const orbit = await core();
    // 28872 decays (error 6) between 50 and 60 minutes after epoch.
    const decaying = verificationCases().find((c) => c.satnum === 28872);
    const sat = orbit.satellite(decaying.line1, decaying.line2);
    assert.equal(sat.propagateMinutes(60).code, OC_RESULT.DECAYED);
    assert.equal(sat.propagateMinutes(60).state, null);
    const batch = sat.propagateManyMinutes(0, 10, 8);
    assert.ok(batch[0] && batch[5]);
    assert.equal(batch[6], null);
  });

  it('wraps a satellite as a SatellitePropagator in ms since 1970', async () => {
    const orbit = await core();
    const sat = orbit.satellite(...ISS);
    const propagator = orbit.propagator('7', 'ISS', ...ISS);
    assert.equal(propagator.id, '7');
    assert.equal(propagator.name, 'ISS');
    const at = Math.round(sat.epochMs + 90 * 60000);
    const minutes = (at - sat.epochMs) / 60000;
    assert.deepEqual(propagator.propagate(at), sat.propagateMinutes(minutes).state);
    assert.deepEqual(propagator.propagate(new Date(at)), sat.propagateMinutes(minutes).state);
    assert.deepEqual(sampleStates(propagator, at, 60000, 3)[2], sat.propagateMinutes(minutes + 2).state);
    assert.equal(orbit.propagator('x', 'x', 'nope', 'nope'), null);
  });

  it('agrees with the Keplerian+J2 model near epoch (same frame and units)', async () => {
    const orbit = await core();
    const sgp4 = orbit.propagator('iss', 'ISS', ...ISS);
    const kepler = keplerianPropagator('iss', 'ISS', tleToElements(parseTle(...ISS)));
    const epoch = parseTle(...ISS).epoch.getTime();
    for (const minutes of [0, 45, 90]) {
      const a = sgp4.propagate(epoch + minutes * 60000);
      const b = kepler.propagate(epoch + minutes * 60000);
      const gap = magnitude({ x: a.position.x - b.position.x, y: a.position.y - b.position.y, z: a.position.z - b.position.z });
      // Mean vs osculating elements put the two tens of km apart, never a
      // frame or unit error's thousands.
      assert.ok(gap < 60, `t+${minutes} min: ${gap.toFixed(1)} km`);
      assert.ok(Math.abs(magnitude(a.velocityKmS) - magnitude(b.velocityKmS)) < 0.05);
    }
  });
});

describe('orbit core: loader', () => {
  const serve = (type, status = 200) => async () => new Response(WASM_BYTES, { status, headers: { 'content-type': type } });

  it('streams with application/wasm and falls back to ArrayBuffer for a wrong MIME type', async () => {
    for (const type of ['application/wasm', 'application/octet-stream']) {
      const loaded = await loadOrbitCore('https://example.test/orbit-core.wasm', serve(type));
      assert.ok(loaded.satellite(...ISS), type);
    }
  });

  it('rejects an HTTP error', async () => {
    await assert.rejects(loadOrbitCore('https://example.test/x.wasm', serve('application/wasm', 404)), /HTTP 404/);
  });

  it('rejects a binary with another ABI version or a missing export', async () => {
    const { instance } = await WebAssembly.instantiate(WASM_BYTES, { env: { emscripten_notify_memory_growth() {} } });
    const exports = { ...instance.exports, oc_abi_version: () => ORBIT_CORE_ABI_VERSION + 1 };
    assert.throws(() => createOrbitCore({ exports }), /ABI/);
    const { oc_propagate_many: _drop, ...missing } = instance.exports;
    assert.throws(() => createOrbitCore({ exports: missing }), /missing export oc_propagate_many/);
  });

  it('store: loads once, notifies, and resolves null (not a throw) when loading fails', async () => {
    resetOrbitCoreForTests();
    let loads = 0;
    let notified = 0;
    const unsubscribe = subscribeOrbitCore(() => { notified += 1; });
    const load = async () => { loads += 1; return core(); };
    const [a, b] = await Promise.all([ensureOrbitCore(load), ensureOrbitCore(load)]);
    assert.equal(a, b);
    assert.equal(loads, 1);
    assert.equal(notified, 1);
    assert.equal(getLoadedOrbitCore(), a);
    assert.equal(await orbitCoreWithin(1), a);
    unsubscribe();

    resetOrbitCoreForTests();
    const warn = console.warn;
    console.warn = () => {};
    try {
      assert.equal(await ensureOrbitCore(async () => { throw new Error('offline'); }), null);
      assert.equal(getLoadedOrbitCore(), null);
    } finally {
      console.warn = warn;
      resetOrbitCoreForTests();
    }
  });
});
