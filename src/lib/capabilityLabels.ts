import type { Capability } from '../types';

/**
 * Display name of every capability a project may declare in `requires`. The
 * `Capability` union is generated from the project schema, so this record is
 * a compile error until it covers exactly the schema's capabilities. Lives
 * here, not constants.ts, because only lazy chunks and the build read it.
 */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  webgpu: 'WebGPU',
  webaudio: 'Web Audio',
  midi: 'Web MIDI',
  wasm: 'WebAssembly',
  webcam: 'Webcam',
};
