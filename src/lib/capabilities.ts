import { useMemo, useSyncExternalStore } from 'react';
import type { Capability } from '../types';

export type CapabilitySupport = Readonly<Record<Capability, boolean>>;

/**
 * Capabilities a project may declare in `requires`: the single source for
 * validation (keys) and display (values). Lives here, not constants.ts,
 * because only lazy chunks and CI read it.
 */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  webgpu: 'WebGPU',
  webaudio: 'Web Audio',
  midi: 'Web MIDI',
  wasm: 'WebAssembly',
  webcam: 'Webcam',
};

/** The slice of the browser global the detectors read, injectable so Node tests need no DOM. */
export interface CapabilityHost {
  navigator?: {
    gpu?: { requestAdapter?: () => Promise<unknown> } | null;
    requestMIDIAccess?: unknown;
    mediaDevices?: { getUserMedia?: unknown };
  };
  AudioContext?: unknown;
  webkitAudioContext?: unknown;
  WebAssembly?: unknown;
}

const browserHost = (): CapabilityHost => globalThis as unknown as CapabilityHost;

/**
 * Synchronous feature detection (API presence only). For `webgpu` that is
 * optimistic: the API can exist while no adapter does — see `probeWebGpuAdapter`.
 */
export function detectCapabilities(host: CapabilityHost = browserHost()): CapabilitySupport {
  const nav = host.navigator;
  return {
    webgpu: nav?.gpu != null,
    webaudio: Boolean(host.AudioContext ?? host.webkitAudioContext),
    midi: typeof nav?.requestMIDIAccess === 'function',
    wasm: typeof host.WebAssembly === 'object',
    // getUserMedia is absent on insecure origins, which is exactly when it can't be used.
    webcam: typeof nav?.mediaDevices?.getUserMedia === 'function',
  };
}

/**
 * `navigator.gpu` is present on browsers that then hand back no adapter
 * (blocklisted GPU, no driver, disabled flag); only a real adapter means a
 * WebGPU project can run. A software fallback adapter still counts.
 */
export async function probeWebGpuAdapter(host: CapabilityHost = browserHost()): Promise<boolean> {
  const gpu = host.navigator?.gpu;
  if (typeof gpu?.requestAdapter !== 'function') return false;
  try {
    return (await gpu.requestAdapter()) != null;
  } catch {
    return false;
  }
}

/** The subset of `requires` this environment cannot satisfy, in declared order. */
export function missingCapabilities(
  requires: readonly Capability[] | null | undefined,
  support: CapabilitySupport,
): Capability[] {
  return requires ? requires.filter((capability) => !support[capability]) : [];
}

// Capabilities don't change during a page's life, so detection is one
// module-level snapshot rather than context. The one exception is the async
// WebGPU adapter probe, which can only ever downgrade `webgpu` to false.
let support: CapabilitySupport | undefined;
let webGpuProbeStarted = false;
const listeners = new Set<() => void>();

const getSupport = (): CapabilitySupport => (support ??= detectCapabilities());
const subscribeNever = (): (() => void) => () => {};

function subscribeToWebGpuProbe(notify: () => void): () => void {
  listeners.add(notify);
  // Probe lazily: only when a rendered project needs WebGPU, never for every visitor.
  if (!webGpuProbeStarted && getSupport().webgpu) {
    webGpuProbeStarted = true;
    void probeWebGpuAdapter().then((hasAdapter) => {
      if (hasAdapter) return;
      support = { ...getSupport(), webgpu: false };
      listeners.forEach((listener) => listener());
    });
  }
  return () => {
    listeners.delete(notify);
  };
}

const NO_REQUIREMENTS: readonly Capability[] = [];

/** Capabilities in `requires` that this browser appears to lack ([] when all are met or none declared). */
export function useMissingCapabilities(requires: readonly Capability[] | null | undefined): Capability[] {
  const needs = requires?.length ? requires : NO_REQUIREMENTS;
  const current = useSyncExternalStore(
    needs.includes('webgpu') ? subscribeToWebGpuProbe : subscribeNever,
    getSupport,
    getSupport,
  );
  return useMemo(() => missingCapabilities(needs, current), [needs, current]);
}
