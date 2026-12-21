import { MainThreadCanvasBackend } from './MainThreadCanvasBackend';
import { OffscreenWorkerBackend } from './OffscreenWorkerBackend';
import { WasmWorkerBackend } from './WasmWorkerBackend';
import { WebGpuWorkerBackend } from './WebGpuWorkerBackend';
import { supportsOffscreenCanvas, supportsWasmVisualCore, supportsWebGpuVisual } from '../support';
import type { EffectKind, VisualBackend } from '../types';

export interface VisualBackendPreference {
  /** Run in the shared visuals worker when the browser supports `OffscreenCanvas`. */
  worker: boolean;
  /** Within the worker, drive the layer with the C++ visual core when it implements this effect. */
  wasm: boolean;
  /** Within the worker, drive the layer with the WebGPU engines when they implement this effect (they fall back to WASM, then JS). */
  gpu?: boolean;
}

/**
 * The host-side half of the fallback chain, most capable first:
 * WebGPU worker -> WASM worker -> JS worker -> main-thread canvas. (Inside the
 * worker each tier that fails to load, or loses its device, steps down the
 * same chain without a round trip to the host.)
 */
export function createVisualBackend(kind: EffectKind, preference: VisualBackendPreference): VisualBackend {
  if (preference.worker && supportsOffscreenCanvas()) {
    if (preference.gpu && supportsWebGpuVisual(kind)) return new WebGpuWorkerBackend(kind);
    if (preference.wasm && supportsWasmVisualCore(kind)) return new WasmWorkerBackend(kind);
    return new OffscreenWorkerBackend(kind);
  }
  return new MainThreadCanvasBackend(kind);
}
