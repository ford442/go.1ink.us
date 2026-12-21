import type { EngineImpl } from './types';

/** localStorage key that overrides the highest engine tier Full mode may use. */
export const VISUAL_ENGINE_STORAGE_KEY = 'curator_visual_engine';

/**
 * The highest tier Full mode uses when nothing is stored. The WebGPU engines
 * stay opt-in (`localStorage.curator_visual_engine = 'webgpu'`) until
 * `npm run bench:visual-gpu` shows a lower worker frame time than WASM on
 * mid-range hardware; flip this to `'webgpu'` only with those numbers.
 */
export const DEFAULT_VISUAL_ENGINE_CEILING: EngineImpl = 'wasm';

/**
 * The tier ceiling for Full mode's ambient layers: `'webgpu'` opts into the
 * GPU engines, `'js'` keeps even Full mode on the JS engines (for comparing
 * tiers in the bench). Below Full mode it doesn't matter; those modes only
 * ever use JS.
 */
export function readVisualEngineCeiling(storage?: Pick<Storage, 'getItem'> | null): EngineImpl {
  let stored: string | null | undefined;
  try {
    // Storage can throw when blocked (privacy settings, sandboxed frames).
    stored = (storage === undefined ? globalThis.localStorage : storage)?.getItem(VISUAL_ENGINE_STORAGE_KEY);
  } catch {
    stored = null;
  }
  return stored === 'js' || stored === 'webgpu' ? stored : DEFAULT_VISUAL_ENGINE_CEILING;
}
