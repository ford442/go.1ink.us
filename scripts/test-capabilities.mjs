import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAPABILITY_LABELS,
  detectCapabilities,
  missingCapabilities,
  probeWebGpuAdapter,
} from '../src/lib/capabilities.ts';
import { projectExtrasError } from '../src/lib/validateProjectExtras.ts';
import { validateProjects } from '../src/lib/validateProjects.ts';
import { getStatusDisplay } from '../src/lib/projectStatus.ts';
import projectsJson from '../src/data/projects.json' with { type: 'json' };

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

describe('requires / testUrl validation (CI)', () => {
  const ok = { url: 'https://go.1ink.us/a/' };

  it('accepts absent, empty, and valid values', () => {
    assert.equal(projectExtrasError(ok), null);
    assert.equal(projectExtrasError({ ...ok, requires: [], testUrl: null }), null);
    assert.equal(projectExtrasError({ ...ok, requires: ['webgpu', 'midi'], testUrl: 'https://test.1ink.us/a/' }), null);
  });

  it('rejects unknown, duplicate, or non-array requires', () => {
    assert.match(projectExtrasError({ ...ok, requires: ['webgpuu'] }), /unknown capability "webgpuu"/);
    assert.match(projectExtrasError({ ...ok, requires: ['wasm', 'wasm'] }), /more than once/);
    assert.match(projectExtrasError({ ...ok, requires: 'webgpu' }), /must be an array/);
  });

  it('rejects a testUrl that is not http(s), is blank, or repeats url', () => {
    assert.match(projectExtrasError({ ...ok, testUrl: 'javascript:alert(1)' }), /http\(s\)/);
    assert.match(projectExtrasError({ ...ok, testUrl: 'ftp://x.example/a' }), /http\(s\)/);
    assert.match(projectExtrasError({ ...ok, testUrl: '' }), /http\(s\)/);
    assert.match(projectExtrasError({ ...ok, testUrl: ok.url }), /differ from url/);
  });

  it('every catalog entry passes', () => {
    for (const project of projectsJson) {
      assert.equal(projectExtrasError(project), null, `${project.title}: ${projectExtrasError(project)}`);
    }
  });
});

describe('project status vocabulary', () => {
  const base = projectsJson[0];

  it('accepts test-only at runtime and rejects unknown statuses', () => {
    assert.doesNotThrow(() => validateProjects([{ ...base, relatedIds: [], status: 'test-only' }]));
    assert.throws(() => validateProjects([{ ...base, relatedIds: [], status: 'testing' }]), /invalid status "testing"/);
  });

  it('has a distinct, labelled display for test-only', () => {
    const display = getStatusDisplay('test-only');
    assert.equal(display.label, 'TEST ONLY');
    assert.notEqual(display.textClass, getStatusDisplay('beta').textClass);
    assert.notEqual(display.textClass, getStatusDisplay('live').textClass);
  });
});
