import type { Engine } from '../engines/types';
import type { EffectKind } from '../types';
import { WEBGPU_VISUAL_EFFECTS } from './gpuEffects';
import { createGpuContext } from './gpuSurface';
import type { GpuContext, GpuSurfaceCanvas } from './gpuSurface';
import { ParticleNetworkGpuEngine } from './particleNetworkGpuEngine';
import { StarfieldGpuEngine } from './starfieldGpuEngine';

/** A WebGPU device in the visuals worker, shared by every ambient layer there: a factory for GPU-backed engines. */
export interface GpuCore {
  readonly effects: ReadonlySet<EffectKind>;
  /** A GPU-backed engine, or null for an effect it doesn't implement or a surface it can't create. */
  createEngine(effect: EffectKind): Engine | null;
  /**
   * Called once if the device is lost or reports an error; every engine from
   * this core is then dead, and the runtime moves their layers down the chain.
   */
  onLost(listener: (reason: string) => void): void;
}

/** Wraps a device. Exposed separately from `loadGpuCore` so Node tests can hand it a fake device and canvas. */
export function createGpuCore(gpu: GpuContext): GpuCore {
  const listeners: ((reason: string) => void)[] = [];
  let lostReason: string | null = null;
  const fail = (reason: string) => {
    if (lostReason !== null) return;
    lostReason = reason;
    for (const listener of listeners.splice(0)) listener(reason);
  };

  void gpu.device.lost?.then((info) => fail(`device lost (${info.reason}): ${info.message}`));
  // A validation or out-of-memory error leaves a frame half drawn, and the
  // next one would repeat it; dropping to the CPU engines beats a blank layer.
  gpu.device.addEventListener?.('uncapturederror', (event) => {
    fail(`GPU error: ${(event as GPUUncapturedErrorEvent).error.message}`);
  });

  return {
    effects: WEBGPU_VISUAL_EFFECTS,
    createEngine(effect) {
      if (lostReason !== null) return null;
      try {
        switch (effect) {
          case 'particleNetwork': return new ParticleNetworkGpuEngine(gpu);
          case 'starfield': return new StarfieldGpuEngine(gpu);
          default: return null;
        }
      } catch {
        return null;
      }
    },
    onLost(listener) {
      if (lostReason !== null) listener(lostReason);
      else listeners.push(listener);
    },
  };
}

interface WorkerGpuHost {
  navigator?: { gpu?: GPU };
  OffscreenCanvas?: typeof OffscreenCanvas;
}

/**
 * Requests the worker's adapter and device. Rejects without a hardware
 * adapter: a software (fallback) adapter would only move the particle network
 * from one CPU path to a slower one.
 */
export async function loadGpuCore(host: WorkerGpuHost = globalThis as WorkerGpuHost): Promise<GpuCore> {
  const gpu = host.navigator?.gpu;
  const Offscreen = host.OffscreenCanvas;
  if (!gpu || !Offscreen) throw new Error('WebGPU is not available in the visuals worker');
  const adapter = await gpu.requestAdapter();
  if (!adapter) throw new Error('no WebGPU adapter');
  const legacyFallback = (adapter as { isFallbackAdapter?: boolean }).isFallbackAdapter;
  if (adapter.info?.isFallbackAdapter ?? legacyFallback) throw new Error('only a software WebGPU adapter is available');
  const device = await adapter.requestDevice({ label: 'ambient-visuals' });
  return createGpuCore(createGpuContext(
    device,
    gpu.getPreferredCanvasFormat(),
    // A real OffscreenCanvas; narrowed to the methods GpuSurface uses.
    (width, height) => new Offscreen(width, height) as unknown as GpuSurfaceCanvas,
  ));
}
