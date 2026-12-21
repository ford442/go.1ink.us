import type { EffectKind } from '../types';

/**
 * Effects the WebGPU engines implement. Host-safe (no WebGPU, no shaders) so
 * the backend picker can consult it without pulling the GPU chunk into the
 * entry bundle. Matrix rain stays on WASM/JS: its cost is glyph rendering,
 * which a 2D canvas already does on the GPU. The cursor and cursor trail have
 * nothing worth moving.
 */
export const WEBGPU_VISUAL_EFFECTS: ReadonlySet<EffectKind> = new Set<EffectKind>(['particleNetwork', 'starfield']);

export function isWebGpuEffect(effect: EffectKind): boolean {
  return WEBGPU_VISUAL_EFFECTS.has(effect);
}
