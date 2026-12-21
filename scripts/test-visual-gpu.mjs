import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGpu, createBlitCtx } from './lib/fakeGpu.mjs';
import { ParticleNetworkGpuEngine } from '../src/lib/visuals/gpu/particleNetworkGpuEngine.ts';
import { StarfieldGpuEngine } from '../src/lib/visuals/gpu/starfieldGpuEngine.ts';
import { createGpuCore, loadGpuCore } from '../src/lib/visuals/gpu/loadGpuCore.ts';
import { createGpuContext, parseAccentRgb } from '../src/lib/visuals/gpu/gpuSurface.ts';
import { isWebGpuEffect } from '../src/lib/visuals/gpu/gpuEffects.ts';
import {
  PARTICLE_COMPUTE_WGSL, PARTICLE_PARAMS_SIZE, PARTICLE_RENDER_WGSL, PARTICLE_STRIDE, STAR_PARAMS_SIZE, STAR_STRIDE, STARFIELD_WGSL,
} from '../src/lib/visuals/gpu/shaders.ts';
import { particleCount } from '../src/lib/visuals/engines/particleNetworkEngine.ts';
import { SHOOTING_STARS, shootingStarSegment } from '../src/lib/visuals/engines/starfieldEngine.ts';
import { acquireSharedGpuDevice, probeHardwareAdapter, requestSharedAdapter, resetSharedGpuForTest } from '../src/lib/gpu/sharedGpu.ts';
import { DEFAULT_VISUAL_ENGINE_CEILING, readVisualEngineCeiling } from '../src/lib/visuals/engineCeiling.ts';

// CPU-side checks for the WebGPU ambient engines (lib/visuals/gpu/) against a
// recording fake device. Shader compilation and pixels need a real GPU; see
// scripts/bench-visual-gpu.mjs.

const OPTS = { accentRgb: '34, 211, 238', theme: 'cyan', density: 1 };

const draws = (log) => log.filter((e) => e[0] === 'render.draw').map((e) => e.slice(1));
const pipelinesDrawn = (log) => log.filter((e) => e[0] === 'render.setPipeline').map((e) => e[1]);

function paramsOf(device, label) {
  const buffer = device.buffers.find((b) => b.label === label && !b.destroyed);
  return { f32: new Float32Array(buffer.data.buffer), u32: new Uint32Array(buffer.data.buffer) };
}

describe('WGSL modules', () => {
  it('declare every entry point the pipelines use, without shadowing WGSL builtins', () => {
    const { device, gpu } = createFakeGpu();
    new ParticleNetworkGpuEngine(gpu);
    new StarfieldGpuEngine(gpu);
    const pipelines = device.log.filter((e) => e[0] === 'createRenderPipeline').length;
    assert.equal(pipelines, 5);
    for (const code of [PARTICLE_COMPUTE_WGSL, PARTICLE_RENDER_WGSL, STARFIELD_WGSL]) {
      assert.doesNotMatch(code, /\bfn (dot|step|distance|length|select|mix|clamp)\(/, 'a user fn must not reuse a builtin name');
    }
    for (const name of ['simulate']) assert.match(PARTICLE_COMPUTE_WGSL, new RegExp(`fn ${name}\\(`));
    for (const name of ['vsLink', 'vsPointer', 'fsLine', 'vsParticle', 'fsParticle']) assert.match(PARTICLE_RENDER_WGSL, new RegExp(`fn ${name}\\(`));
    for (const name of ['vsStar', 'fsStar', 'vsStreak', 'fsStreak']) assert.match(STARFIELD_WGSL, new RegExp(`fn ${name}\\(`));
  });

  it('keep the byte layouts the engines write', () => {
    // Particle: vec2f pos, vec2f vel, f32 radius, f32 pad. Params: 2+2 floats, vec4f, u32 + 3 f32.
    assert.equal(PARTICLE_STRIDE, 24);
    assert.equal(PARTICLE_PARAMS_SIZE, 48);
    // Star: vec2f pos + 4 f32. Params: vec2f + 2 f32, 3 x vec4f.
    assert.equal(STAR_STRIDE, 24);
    assert.equal(STAR_PARAMS_SIZE, 64);
  });
});

describe('ParticleNetworkGpuEngine', () => {
  it('seeds the JS engine\'s particle count into a storage buffer and simulates it in one compute dispatch', () => {
    const { device, gpu } = createFakeGpu();
    const engine = new ParticleNetworkGpuEngine(gpu);
    engine.init(createBlitCtx(), 1920, 1080, OPTS);
    assert.equal(engine.particleCount, particleCount(1920, 1080, 1));
    assert.equal(engine.particleCount, 110);

    const particles = device.buffers.find((b) => b.label === 'particleNetwork.particles');
    assert.equal(particles.size, 110 * PARTICLE_STRIDE);
    const data = new Float32Array(particles.data.buffer);
    for (let i = 0; i < 110; i++) {
      const o = i * 6;
      assert.ok(data[o] >= 0 && data[o] <= 1920);
      assert.ok(data[o + 1] >= 0 && data[o + 1] <= 1080);
      assert.ok(Math.abs(data[o + 2]) <= 0.25 && Math.abs(data[o + 3]) <= 0.25, 'normal-mode speed');
      assert.ok(data[o + 4] >= 0.4 && data[o + 4] <= 2.0, 'normal-mode radius');
    }

    device.log.length = 0;
    engine.tick(16);
    assert.deepEqual(device.log.find((e) => e[0] === 'compute.dispatch'), ['compute.dispatch', 2]);
    assert.deepEqual(pipelinesDrawn(device.log), ['particleNetwork.links', 'particleNetwork.particles']);
    assert.deepEqual(draws(device.log), [[6, 110 * 110], [6, 110]]);
    assert.deepEqual(device.log.at(-1), ['submit', 1]);
  });

  it('writes viewport, pointer, accent and distances into the uniform', () => {
    const { device, gpu } = createFakeGpu();
    const engine = new ParticleNetworkGpuEngine(gpu);
    engine.init(createBlitCtx(), 800, 600, { ...OPTS, accentRgb: '255, 0, 51' });
    engine.tick(16);
    let { f32, u32 } = paramsOf(device, 'particleNetwork.params');
    assert.deepEqual([...f32.slice(0, 2)], [800, 600]);
    assert.equal(f32[7], 0, 'no pointer yet');
    assert.deepEqual([...f32.slice(4, 7)].map((c) => Math.round(c * 255)), [255, 0, 51]);
    assert.equal(u32[8], engine.particleCount);
    assert.equal(f32[9], 118);
    assert.equal(f32[10], 155);

    engine.setPointer(100, 200);
    device.log.length = 0;
    engine.tick(32);
    ({ f32 } = paramsOf(device, 'particleNetwork.params'));
    assert.deepEqual([...f32.slice(2, 4)], [100, 200]);
    assert.equal(f32[7], 1);
    assert.ok(pipelinesDrawn(device.log).includes('particleNetwork.pointerLinks'));
  });

  it('reallocates for God Mode, destroying the old buffer, and keeps it when the count shrinks', () => {
    const { device, gpu } = createFakeGpu();
    const engine = new ParticleNetworkGpuEngine(gpu);
    engine.init(createBlitCtx(), 1920, 1080, OPTS);
    const first = device.buffers.find((b) => b.label === 'particleNetwork.particles');
    engine.setDensity(2);
    assert.equal(engine.particleCount, 220);
    assert.ok(first.destroyed);
    const second = device.buffers.find((b) => b.label === 'particleNetwork.particles' && !b.destroyed);
    assert.equal(second.size, 220 * PARTICLE_STRIDE);
    engine.setDensity(1);
    assert.ok(!second.destroyed, 'a smaller count reuses the buffer');
    // A God Mode particle is faster and larger.
    engine.setDensity(2);
    const data = new Float32Array(device.buffers.find((b) => b.label === 'particleNetwork.particles' && !b.destroyed).data.buffer);
    assert.ok([...Array(220).keys()].some((i) => data[i * 6 + 4] > 2));
  });

  it('still clears and blits an empty viewport, with a 1px surface', () => {
    const { device, gpu, canvases } = createFakeGpu();
    const engine = new ParticleNetworkGpuEngine(gpu);
    const ctx = createBlitCtx();
    engine.init(ctx, 0, 0, OPTS);
    engine.tick(16);
    assert.equal(engine.particleCount, 0);
    assert.equal(device.log.filter((e) => e[0] === 'compute.dispatch').length, 0);
    assert.deepEqual(draws(device.log), []);
    assert.ok(device.log.some((e) => e[0] === 'beginRenderPass' && e[1] === 'clear'));
    assert.deepEqual([canvases[0].width, canvases[0].height], [1, 1]);
    assert.equal(ctx.calls.filter((c) => c[0] === 'drawImage').length, 1);
  });

  it('blits each frame onto the layer canvas and closes the bitmap', () => {
    const { gpu, canvases } = createFakeGpu();
    const engine = new ParticleNetworkGpuEngine(gpu);
    const ctx = createBlitCtx();
    engine.init(ctx, 640, 480, OPTS);
    engine.tick(16);
    assert.deepEqual(ctx.calls[0], ['clearRect', 0, 0, 640, 480]);
    const [, bitmap, x, y] = ctx.calls[1];
    assert.deepEqual([bitmap.width, bitmap.height, x, y], [640, 480, 0, 0]);
    assert.ok(bitmap.closed);
    assert.equal(canvases[0].configured.alphaMode, 'premultiplied');
  });

  it('compiles its pipelines once per device, however many layers use them', () => {
    const { device, gpu } = createFakeGpu();
    new ParticleNetworkGpuEngine(gpu);
    new ParticleNetworkGpuEngine(gpu);
    assert.equal(device.log.filter((e) => e[0] === 'createShaderModule').length, 2, 'compute + render module, once');
  });

  it('releases its GPU resources on dispose', () => {
    const { device, gpu, canvases } = createFakeGpu();
    const engine = new ParticleNetworkGpuEngine(gpu);
    engine.init(createBlitCtx(), 800, 600, OPTS);
    engine.dispose();
    assert.ok(device.buffers.every((b) => b.destroyed));
    assert.equal(canvases[0].configured, null);
  });
});

describe('StarfieldGpuEngine', () => {
  it('draws every star and both streak slots, and hides the streaks before their delay', () => {
    const { device, gpu } = createFakeGpu();
    const engine = new StarfieldGpuEngine(gpu);
    engine.init(createBlitCtx(), 1920, 1080, OPTS);
    assert.equal(engine.starCount, 75);
    engine.tick(1000);
    engine.tick(2000);
    const { f32 } = paramsOf(device, 'starfield.params');
    assert.equal(f32[2], 1000, 'time counts from the first tick');
    assert.deepEqual([f32[12], f32[13]], [0, 0]);
    assert.deepEqual(draws(device.log).slice(-2), [[6, 75], [6, 2]]);
  });

  it('places the streaks where the 2D engine draws them', () => {
    const { device, gpu } = createFakeGpu();
    const engine = new StarfieldGpuEngine(gpu);
    engine.init(createBlitCtx(), 1600, 900, OPTS);
    engine.tick(0);
    engine.tick(5300);
    const { f32 } = paramsOf(device, 'starfield.params');
    const expected = shootingStarSegment(SHOOTING_STARS[0], 5300, 1600, 900);
    assert.ok(expected && expected.opacity > 0);
    const near = (a, b) => Math.abs(a - b) < 1e-3;
    assert.ok(near(f32[4], expected.tailX) && near(f32[5], expected.tailY));
    assert.ok(near(f32[6], expected.headX) && near(f32[7], expected.headY));
    assert.ok(near(f32[12], expected.opacity));
    assert.equal(f32[13], 0, 'the second streak starts at 12 s');
  });

  it('scales the star count with density', () => {
    const { gpu } = createFakeGpu();
    const engine = new StarfieldGpuEngine(gpu);
    engine.init(createBlitCtx(), 800, 600, OPTS);
    engine.setDensity(2);
    assert.equal(engine.starCount, 150);
  });
});

describe('GpuCore', () => {
  it('implements the particle network and starfield only', () => {
    const { gpu } = createFakeGpu();
    const core = createGpuCore(gpu);
    assert.ok(core.createEngine('particleNetwork') instanceof ParticleNetworkGpuEngine);
    assert.ok(core.createEngine('starfield') instanceof StarfieldGpuEngine);
    for (const effect of ['matrixRain', 'cursor', 'cursorTrail']) {
      assert.equal(core.createEngine(effect), null);
      assert.equal(isWebGpuEffect(effect), false);
    }
    assert.ok(isWebGpuEffect('particleNetwork') && isWebGpuEffect('starfield'));
  });

  it('returns null rather than throwing when a surface cannot be created', () => {
    const { device } = createFakeGpu();
    const gpu = createGpuContext(device, 'bgra8unorm', () => ({ width: 1, height: 1, getContext: () => null }));
    assert.equal(createGpuCore(gpu).createEngine('starfield'), null);
  });

  it('reports a device loss once, and hands out no engines afterwards', async () => {
    const { device, gpu } = createFakeGpu();
    const core = createGpuCore(gpu);
    const reasons = [];
    core.onLost((r) => reasons.push(r));
    device.lose('unknown', 'driver reset');
    await new Promise((resolve) => setImmediate(resolve));
    device.emitError('late');
    assert.deepEqual(reasons, ['device lost (unknown): driver reset']);
    assert.equal(core.createEngine('starfield'), null);
    const late = [];
    core.onLost((r) => late.push(r));
    assert.equal(late.length, 1, 'a listener added after the loss hears about it at once');
  });

  it('treats an uncaptured GPU error as a loss', () => {
    const { device, gpu } = createFakeGpu();
    const core = createGpuCore(gpu);
    const reasons = [];
    core.onLost((r) => reasons.push(r));
    device.emitError('Invalid ShaderModule');
    assert.deepEqual(reasons, ['GPU error: Invalid ShaderModule']);
  });
});

describe('loadGpuCore', () => {
  const host = (adapter) => ({
    OffscreenCanvas: class { constructor(w, h) { this.width = w; this.height = h; } },
    navigator: { gpu: { requestAdapter: async () => adapter, getPreferredCanvasFormat: () => 'rgba8unorm' } },
  });

  it('rejects without WebGPU, without an adapter, or with a software adapter', async () => {
    await assert.rejects(loadGpuCore({ navigator: {} }), /not available/);
    await assert.rejects(loadGpuCore(host(null)), /no WebGPU adapter/);
    await assert.rejects(loadGpuCore(host({ info: { isFallbackAdapter: true } })), /software/);
    await assert.rejects(loadGpuCore(host({ isFallbackAdapter: true })), /software/);
  });

  it('requests one device on a hardware adapter', async () => {
    let requests = 0;
    const { device } = createFakeGpu();
    const core = await loadGpuCore(host({ info: { isFallbackAdapter: false }, requestDevice: async () => { requests++; return device; } }));
    assert.equal(requests, 1);
    assert.deepEqual([...core.effects].sort(), ['particleNetwork', 'starfield']);
  });
});

describe('parseAccentRgb', () => {
  it('parses the ambientSignals format and tolerates junk', () => {
    assert.deepEqual(parseAccentRgb('255, 0, 51').map((c) => Math.round(c * 255)), [255, 0, 51]);
    assert.deepEqual(parseAccentRgb('nope'), [1, 1, 1]);
    assert.deepEqual(parseAccentRgb('300,-5,0').map((c) => Math.round(c * 255)), [255, 0, 0]);
  });
});

describe('shared main-thread GPU device', () => {
  function withNavigator(gpu, fn) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { gpu } });
    resetSharedGpuForTest();
    return fn().finally(() => {
      resetSharedGpuForTest();
      if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
      else delete globalThis.navigator;
    });
  }

  it('requests the adapter once and the device once, with every adapter feature', () => {
    let adapters = 0;
    let devices = 0;
    let lose;
    const device = { lost: new Promise((resolve) => { lose = resolve; }) };
    const requested = [];
    const adapter = {
      info: { isFallbackAdapter: false },
      features: new Set(['float32-filterable', 'timestamp-query']),
      requestDevice: async (d) => { devices++; requested.push(d); return device; },
    };
    return withNavigator({ requestAdapter: async () => { adapters++; return adapter; } }, async () => {
      assert.equal(await probeHardwareAdapter(), true);
      const [a, b] = await Promise.all([acquireSharedGpuDevice(), acquireSharedGpuDevice()]);
      assert.equal(a, device);
      assert.equal(b, device);
      assert.equal(adapters, 1);
      assert.equal(devices, 1);
      assert.deepEqual(requested[0].requiredFeatures, ['float32-filterable', 'timestamp-query']);

      // After a loss the next caller gets a fresh adapter and device.
      lose({ reason: 'unknown' });
      await new Promise((resolve) => setImmediate(resolve));
      await acquireSharedGpuDevice();
      assert.equal(adapters, 2);
      assert.equal(devices, 2);
    });
  });

  it('gives no device on a software adapter, and retries a missing adapter', () => {
    let calls = 0;
    return withNavigator({ requestAdapter: async () => (++calls === 1 ? null : { info: { isFallbackAdapter: true } }) }, async () => {
      assert.equal(await requestSharedAdapter(), null);
      assert.equal(await probeHardwareAdapter(), false);
      assert.equal(calls, 2);
      assert.equal(await acquireSharedGpuDevice(), null);
    });
  });
});

describe('readVisualEngineCeiling', () => {
  const storage = (value) => ({ getItem: () => value });
  it('defaults to WASM and only accepts known tiers', () => {
    assert.equal(DEFAULT_VISUAL_ENGINE_CEILING, 'wasm');
    assert.equal(readVisualEngineCeiling(null), 'wasm');
    assert.equal(readVisualEngineCeiling(storage(null)), 'wasm');
    assert.equal(readVisualEngineCeiling(storage('webgpu')), 'webgpu');
    assert.equal(readVisualEngineCeiling(storage('js')), 'js');
    assert.equal(readVisualEngineCeiling(storage('webgl')), 'wasm');
  });
});
