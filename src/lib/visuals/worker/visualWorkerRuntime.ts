import { createEngine } from '../engines/createEngine';
import type { Engine, TransferableCanvas } from '../engines/types';
import type { GpuCore } from '../gpu/loadGpuCore';
import type { HostToWorkerMessage, LayerInitPayload, WorkerFrameStats, WorkerToHostMessage } from '../protocol';
import type { EffectKind, EngineImpl } from '../types';
import type { VisualCore } from '../wasm/loadVisualCore';
import { LayerEngine } from './layerEngine';

interface Layer {
  canvas: TransferableCanvas;
  effect: EffectKind;
  engine: LayerEngine;
  /** What the host asked for; `engine.impl` is what's actually running (they differ while a core loads, or after it fails). */
  requested: EngineImpl;
  running: boolean;
  /** Whether this layer's last tick() asked to keep going (false = parked until something wakes it). */
  demandsFrame: boolean;
  /** Frame statistics since the last `takeStats()`. */
  ticks: number;
  tickMs: number;
}

export type PostMessageFn = (message: WorkerToHostMessage) => void;
export type EngineFactory = (effect: LayerInitPayload['effect']) => Engine;
export type ScheduleFrameFn = (callback: (time: number) => void) => unknown;
export type CancelFrameFn = (handle: unknown) => void;
/** Loads the WASM visual core. Called at most once, on the first layer that needs `'wasm'`. */
export type WasmCoreLoader = () => Promise<VisualCore>;
/** Requests the worker's WebGPU device. Called at most once, on the first layer that requests `'webgpu'`. */
export type GpuCoreLoader = () => Promise<GpuCore>;

/** Anything that hands out engines for a tier above plain JS. */
interface EngineCore {
  createEngine(effect: EffectKind): Engine | null;
  onLost?(listener: (reason: string) => void): void;
}

type CoreTier = Exclude<EngineImpl, 'js'>;

interface CoreSlot {
  readonly label: string;
  readonly loader: (() => Promise<EngineCore>) | null;
  /** undefined: not loaded (or loading); null: failed or lost, that tier is skipped from now on. */
  core: EngineCore | null | undefined;
  load: Promise<void> | null;
}

/** Each request walks down its chain until a tier can run the effect. */
const FALLBACK_CHAIN: Record<EngineImpl, readonly EngineImpl[]> = {
  webgpu: ['webgpu', 'wasm', 'js'],
  wasm: ['wasm', 'js'],
  js: ['js'],
};

/** How many shared-loop frame intervals the stats keep between requests. */
const MAX_FRAME_SAMPLES = 4096;

function defaultSchedule(callback: (time: number) => void): unknown {
  if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
  // Dedicated workers don't reliably expose requestAnimationFrame; fall back to a ~60fps timer.
  return setTimeout(() => callback(performance.now()), 16);
}

function defaultCancel(handle: unknown): void {
  if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle as number);
  else clearTimeout(handle as ReturnType<typeof setTimeout>);
}

/**
 * Protocol handler that owns every visual layer running inside the visuals
 * worker and drives one shared frame loop for all of them (rather than one
 * rAF per effect). Deliberately decoupled from `self`/`postMessage` — the
 * real worker entry (`visualWorker.ts`) just wires this up — so it can run,
 * and be exercised with a fake worker/canvas, under Node in
 * scripts/test-visual-worker-protocol.mjs.
 */
export class VisualWorkerRuntime {
  private layers = new Map<string, Layer>();
  private loopHandle: unknown = null;
  private readonly slots: Record<CoreTier, CoreSlot>;
  private lastFrameTime: number | null = null;
  private frameIntervals: number[] = [];

  constructor(
    private postMessage: PostMessageFn,
    private engineFactory: EngineFactory = createEngine,
    private scheduleFrame: ScheduleFrameFn = defaultSchedule,
    private cancelFrame: CancelFrameFn = defaultCancel,
    /** Without a loader, `'wasm'` requests run on the JS engines. */
    loadWasmCore: WasmCoreLoader | null = null,
    /** Without a loader, `'webgpu'` requests start at the WASM tier. */
    loadGpuCore: GpuCoreLoader | null = null,
  ) {
    this.slots = {
      wasm: { label: 'WASM visual core', loader: loadWasmCore, core: undefined, load: null },
      webgpu: { label: 'WebGPU visual core', loader: loadGpuCore, core: undefined, load: null },
    };
  }

  handleMessage(message: HostToWorkerMessage): void {
    switch (message.type) {
      case 'init':
        this.handleInit(message.payload);
        break;
      case 'resize':
        this.withLayer(message.layerId, (layer) => {
          layer.canvas.width = message.width;
          layer.canvas.height = message.height;
          layer.engine.resize(message.width, message.height);
          layer.demandsFrame = true;
        });
        this.ensureLoop();
        break;
      case 'setTheme':
        this.withLayer(message.layerId, (layer) => {
          layer.engine.setTheme(message.accentRgb, message.theme);
          layer.demandsFrame = true;
        });
        this.ensureLoop();
        break;
      case 'setPointer':
        this.withLayer(message.layerId, (layer) => {
          layer.engine.setPointer(message.x, message.y);
          layer.demandsFrame = true;
        });
        this.ensureLoop();
        break;
      case 'setDensity':
        this.withLayer(message.layerId, (layer) => {
          layer.engine.setDensity(message.density);
          layer.demandsFrame = true;
        });
        this.ensureLoop();
        break;
      case 'setHover':
        this.withLayer(message.layerId, (layer) => {
          layer.engine.setHover(message.hovering);
          layer.demandsFrame = true;
        });
        this.ensureLoop();
        break;
      case 'setRunning':
        this.withLayer(message.layerId, (layer) => {
          layer.running = message.running;
          if (message.running) layer.demandsFrame = true;
        });
        this.ensureLoop();
        break;
      case 'setEngine':
        this.withLayer(message.layerId, (layer) => {
          layer.requested = message.engine;
          this.selectEngine(message.layerId, layer);
        });
        this.ensureLoop();
        break;
      case 'dispose':
        this.withLayer(message.layerId, (layer) => layer.engine.dispose());
        this.layers.delete(message.layerId);
        break;
    }
  }

  private withLayer(layerId: string, fn: (layer: Layer) => void): void {
    const layer = this.layers.get(layerId);
    if (layer) fn(layer);
  }

  private handleInit(payload: LayerInitPayload): void {
    const ctx = payload.canvas.getContext('2d');
    if (!ctx) {
      this.postMessage({ type: 'error', layerId: payload.layerId, message: '2D context unavailable' });
      return;
    }
    payload.canvas.width = payload.width;
    payload.canvas.height = payload.height;

    const engine = new LayerEngine();
    engine.init(ctx, payload.width, payload.height, {
      accentRgb: payload.accentRgb,
      theme: payload.theme,
      density: payload.density,
    });

    const layer: Layer = {
      canvas: payload.canvas,
      effect: payload.effect,
      engine,
      requested: payload.engine ?? 'js',
      running: true,
      demandsFrame: true,
      ticks: 0,
      tickMs: 0,
    };
    this.layers.set(payload.layerId, layer);
    this.postMessage({ type: 'ready', layerId: payload.layerId });
    this.selectEngine(payload.layerId, layer);
    this.ensureLoop();
  }

  /**
   * Points the layer at the best engine available now, walking its fallback
   * chain (`'webgpu'` -> `'wasm'` -> `'js'`) and skipping tiers that have no
   * loader, failed, or don't implement the effect. A tier that is still
   * loading stops the walk: a fresh layer waits (parked, drawing nothing),
   * a running one keeps its current engine until the swap.
   */
  private selectEngine(layerId: string, layer: Layer): void {
    for (const impl of FALLBACK_CHAIN[layer.requested]) {
      if (impl === 'js') {
        if (layer.engine.impl !== 'js') this.attach(layerId, layer, this.engineFactory(layer.effect), 'js');
        return;
      }
      const slot = this.slots[impl];
      if (!slot.loader) continue;
      if (layer.engine.impl === impl) return;
      if (slot.core === undefined) {
        this.startLoad(impl);
        return;
      }
      const engine = slot.core?.createEngine(layer.effect) ?? null;
      if (engine) {
        this.attach(layerId, layer, engine, impl);
        return;
      }
    }
  }

  private attach(layerId: string, layer: Layer, engine: Engine, impl: EngineImpl): void {
    layer.engine.use(engine, impl);
    layer.demandsFrame = true;
    this.postMessage({ type: 'engine', layerId, engine: impl });
  }

  private startLoad(tier: CoreTier): void {
    const slot = this.slots[tier];
    const load = slot.loader;
    if (slot.load || !load) return;
    // Starts the fetch now; the executor also turns a synchronous throw into a rejection.
    slot.load = new Promise<EngineCore>((resolve) => resolve(load()))
      .then(
        (core) => {
          slot.core = core;
          core.onLost?.((reason) => this.failTier(tier, reason));
        },
        (error: unknown) => {
          slot.core = null;
          const reason = error instanceof Error ? error.message : String(error);
          this.postMessage({ type: 'error', message: `${slot.label} unavailable, falling back: ${reason}` });
        },
      )
      .then(() => this.reselectAll());
  }

  /** A loaded tier stopped working (GPU device lost, an engine threw): move its layers down their chains. */
  private failTier(tier: CoreTier, reason: string): void {
    const slot = this.slots[tier];
    if (slot.core === null) return;
    slot.core = null;
    this.postMessage({ type: 'error', message: `${slot.label} stopped, falling back: ${reason}` });
    for (const layer of this.layers.values()) {
      if (layer.engine.impl === tier) layer.engine.detach();
    }
    this.reselectAll();
  }

  private reselectAll(): void {
    for (const [layerId, layer] of this.layers) {
      if (layer.requested !== 'js') this.selectEngine(layerId, layer);
    }
    this.ensureLoop();
  }

  /** Test-only: resolves once a pending WASM core load has settled and waiting layers were re-pointed. */
  wasmSettledForTest(): Promise<void> {
    return this.slots.wasm.load ?? Promise.resolve();
  }

  /** Test-only: the same for the WebGPU core. */
  gpuSettledForTest(): Promise<void> {
    return this.slots.webgpu.load ?? Promise.resolve();
  }

  private hasFrameDemand(): boolean {
    return Array.from(this.layers.values()).some((layer) => layer.running && layer.demandsFrame);
  }

  private tickLayer(layer: Layer, time: number): void {
    const impl = layer.engine.impl;
    const start = performance.now();
    try {
      if (layer.engine.tick(time) === false) layer.demandsFrame = false;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (impl && impl !== 'js') {
        this.failTier(impl, reason);
      } else {
        // Nothing below JS to fall back to: park the layer instead of throwing every frame.
        layer.demandsFrame = false;
        this.postMessage({ type: 'error', message: `visual engine failed: ${reason}` });
      }
      return;
    }
    if (impl) {
      layer.ticks++;
      layer.tickMs += performance.now() - start;
    }
  }

  private ensureLoop(): void {
    if (!this.hasFrameDemand() || this.loopHandle !== null) return;

    const step = (time: number) => {
      this.loopHandle = null;
      if (this.lastFrameTime !== null && this.frameIntervals.length < MAX_FRAME_SAMPLES) {
        this.frameIntervals.push(time - this.lastFrameTime);
      }
      this.lastFrameTime = time;
      for (const layer of this.layers.values()) {
        if (layer.running && layer.demandsFrame) this.tickLayer(layer, time);
      }
      if (this.hasFrameDemand()) this.loopHandle = this.scheduleFrame(step);
      // A parked loop restarts with a fresh interval, not one spanning the idle gap.
      else this.lastFrameTime = null;
    };
    this.loopHandle = this.scheduleFrame(step);
  }

  /** Frame statistics since the last call, then reset. Read by the browser bench through the worker entry. */
  takeStats(): WorkerFrameStats {
    const intervals = this.frameIntervals.sort((a, b) => a - b);
    this.frameIntervals = [];
    const frames = intervals.length;
    const stats: WorkerFrameStats = {
      frames,
      meanFrameMs: frames ? intervals.reduce((sum, ms) => sum + ms, 0) / frames : 0,
      p95FrameMs: frames ? intervals[Math.min(frames - 1, Math.floor(frames * 0.95))]! : 0,
      layers: [],
    };
    for (const [layerId, layer] of this.layers) {
      stats.layers.push({
        layerId,
        effect: layer.effect,
        engine: layer.engine.impl,
        ticks: layer.ticks,
        meanTickMs: layer.ticks ? layer.tickMs / layer.ticks : 0,
      });
      layer.ticks = 0;
      layer.tickMs = 0;
    }
    return stats;
  }

  /** Test-only escape hatch: advance every running layer by one frame without a real timer. */
  tickForTest(time: number): void {
    for (const layer of this.layers.values()) {
      if (layer.running) this.tickLayer(layer, time);
    }
  }

  /** Test-only: whether the shared loop is currently scheduled. */
  isLoopRunningForTest(): boolean {
    return this.loopHandle !== null;
  }

  dispose(): void {
    if (this.loopHandle !== null) this.cancelFrame(this.loopHandle);
    this.loopHandle = null;
    for (const layer of this.layers.values()) layer.engine.dispose();
    this.layers.clear();
  }
}
