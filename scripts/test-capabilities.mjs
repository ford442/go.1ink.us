import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPABILITY_LABELS,
  detectCapabilities,
  missingCapabilities,
  probeWebGpuAdapter,
} from '../src/lib/capabilities.ts';
import { validateCatalog } from '../vite-plugins/catalog/validate.ts';
import { getStatusDisplay } from '../src/lib/projectStatus.ts';
import projectsJson from '../src/data/projects.json' with { type: 'json' };
import schema from '../src/data/project.schema.json' with { type: 'json' };

const fullHost = () => ({
  navigator: {
    gpu: { requestAdapter: async () => ({}) },
    requestMIDIAccess: () => {},
    mediaDevices: { getUserMedia: () => {} },
  },
  AudioContext: class {},
  WebAssembly: {},
});

describe('capability detection', () => {
  it('reports every capability on a fully featured host', () => {
    assert.deepEqual(detectCapabilities(fullHost()), {
      webgpu: true, webaudio: true, midi: true, wasm: true, webcam: true,
    });
  });

  it('reports nothing on an empty host (no navigator, no globals)', () => {
    assert.deepEqual(detectCapabilities({}), {
      webgpu: false, webaudio: false, midi: false, wasm: false, webcam: false,
    });
  });

  it('accepts the prefixed webkitAudioContext', () => {
    assert.equal(detectCapabilities({ webkitAudioContext: class {} }).webaudio, true);
  });

  it('treats a missing mediaDevices (insecure origin) as no webcam', () => {
    const host = fullHost();
    delete host.navigator.mediaDevices;
    assert.equal(detectCapabilities(host).webcam, false);
  });

  it('detects each capability independently', () => {
    const host = fullHost();
    delete host.navigator.requestMIDIAccess;
    const support = detectCapabilities(host);
    assert.equal(support.midi, false);
    assert.equal(support.webgpu && support.webaudio && support.wasm && support.webcam, true);
  });

  it('exposes a label for exactly the five documented capabilities', () => {
    assert.deepEqual(Object.keys(CAPABILITY_LABELS).sort(), ['midi', 'wasm', 'webaudio', 'webcam', 'webgpu']);
  });
});

describe('WebGPU adapter probe', () => {
  const withGpu = (requestAdapter) => ({ navigator: { gpu: { requestAdapter } } });

  it('is false when the API is absent', async () => {
    assert.equal(await probeWebGpuAdapter({ navigator: {} }), false);
    assert.equal(await probeWebGpuAdapter({}), false);
  });

  it('is false when the API exists but yields no adapter', async () => {
    assert.equal(await probeWebGpuAdapter(withGpu(async () => null)), false);
  });

  it('is false when requesting an adapter throws', async () => {
    assert.equal(await probeWebGpuAdapter(withGpu(async () => { throw new Error('denied'); })), false);
  });

  it('is true for any adapter, including a software fallback', async () => {
    assert.equal(await probeWebGpuAdapter(withGpu(async () => ({ isFallbackAdapter: true }))), true);
  });
});

describe('missingCapabilities', () => {
  const support = { webgpu: false, webaudio: true, midi: false, wasm: true, webcam: true };

  it('returns the unmet requirements in declared order', () => {
    assert.deepEqual(missingCapabilities(['midi', 'webaudio', 'webgpu'], support), ['midi', 'webgpu']);
  });

  it('returns [] when everything is met or nothing is declared', () => {
    assert.deepEqual(missingCapabilities(['webaudio', 'wasm'], support), []);
    assert.deepEqual(missingCapabilities(undefined, support), []);
    assert.deepEqual(missingCapabilities(null, support), []);
    assert.deepEqual(missingCapabilities([], support), []);
  });
});

describe('requires / testUrl validation (build time)', () => {
  const base = projectsJson[0];
  // Problems for one project; ids/relatedIds are neutralised so only the field under test matters.
  const problemsFor = (overrides) => validateCatalog([{ ...base, relatedIds: [], ...overrides }]);

  it('accepts absent, empty, and valid values', () => {
    assert.deepEqual(problemsFor({}), []);
    assert.deepEqual(problemsFor({ requires: [], testUrl: null }), []);
    assert.deepEqual(problemsFor({ requires: ['webgpu', 'midi'], testUrl: 'https://test.1ink.us/a/' }), []);
  });

  it('rejects unknown, duplicate, or non-array requires', () => {
    assert.match(problemsFor({ requires: ['webgpuu'] }).join('\n'), /requires\[0\] must be one of webgpu, webaudio, midi, wasm, webcam \(got "webgpuu"\)/);
    assert.match(problemsFor({ requires: ['wasm', 'wasm'] }).join('\n'), /requires lists the same value more than once/);
    assert.match(problemsFor({ requires: 'webgpu' }).join('\n'), /requires must be array/);
  });

  it('rejects a testUrl that is not http(s), is blank, or repeats url', () => {
    for (const testUrl of ['javascript:alert(1)', 'ftp://x.example/a', '']) {
      assert.match(problemsFor({ testUrl }).join('\n'), /testUrl is malformed/, testUrl);
    }
    assert.match(problemsFor({ testUrl: base.url }).join('\n'), /testUrl must differ from url/);
  });

  it('every catalog entry passes', () => {
    assert.deepEqual(validateCatalog(projectsJson), []);
  });

  it('CAPABILITY_LABELS covers exactly the schema capabilities', () => {
    assert.deepEqual(Object.keys(CAPABILITY_LABELS).sort(), [...schema.$defs.capability.enum].sort());
  });
});

describe('project status vocabulary', () => {
  const base = projectsJson[0];

  it('accepts test-only at runtime and rejects unknown statuses', () => {
    assert.deepEqual(validateCatalog([{ ...base, relatedIds: [], status: 'test-only' }]), []);
    assert.match(validateCatalog([{ ...base, relatedIds: [], status: 'testing' }]).join('\n'), /status must be one of live, beta, test-only, archived, wip \(got "testing"\)/);
  });

  it('has a distinct, labelled display for test-only', () => {
    const display = getStatusDisplay('test-only');
    assert.equal(display.label, 'TEST ONLY');
    assert.notEqual(display.textClass, getStatusDisplay('beta').textClass);
    assert.notEqual(display.textClass, getStatusDisplay('live').textClass);
  });
});
