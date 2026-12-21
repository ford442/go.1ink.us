import { isWebGpuEffect } from './gpu/gpuEffects';
import { isWasmEffect } from './wasm/visualCoreAbi';
import type { EffectKind } from './types';

/** Feature-detect `OffscreenCanvas` + `transferControlToOffscreen` before ever spawning the visuals worker. */
export function supportsOffscreenCanvas(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof OffscreenCanvas === 'undefined') return false;
  return typeof HTMLCanvasElement !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype;
}

export function supportsWebAssembly(): boolean {
  return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
}

/** Whether a worker layer for `effect` may request the WASM core: the core implements it and the browser runs WASM. */
export function supportsWasmVisualCore(effect: EffectKind): boolean {
  return isWasmEffect(effect) && supportsWebAssembly();
}

/**
 * Whether a worker layer for `effect` may request the WebGPU engines: they
 * implement it and the page exposes WebGPU at all. Whether an adapter really
 * exists is an async question the caller has already answered
 * (`useAmbientGpu`); the worker still falls back if its own request fails.
 */
export function supportsWebGpuVisual(effect: EffectKind): boolean {
  return isWebGpuEffect(effect) && typeof navigator !== 'undefined' && 'gpu' in navigator;
}
