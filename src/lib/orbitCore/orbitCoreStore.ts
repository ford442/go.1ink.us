// One orbit core per page, fetched on first need. Only lazy Orbital Ops code
// (lib/orbitalOps.ts consumers: the panel, the constellation overlays, the
// `passes`/`horizon` terminal bodies) imports this, so neither the adapter nor
// the `.wasm` reference ever reaches the entry chunk.
//
// A failed load resolves null for the rest of the session: callers keep the
// Keplerian+J2 propagator, exactly as before the core existed.
import { loadOrbitCore, type OrbitCore } from './loadOrbitCore';

let pending: Promise<OrbitCore | null> | null = null;
let loaded: OrbitCore | null = null;
const listeners = new Set<() => void>();

/** Starts the load (once) and resolves the core, or null if it can't be loaded. */
export function ensureOrbitCore(load: () => Promise<OrbitCore> = loadOrbitCore): Promise<OrbitCore | null> {
  pending ??= load().then(
    (core) => {
      loaded = core;
      for (const listener of listeners) listener();
      return core;
    },
    (error: unknown) => {
      console.warn('[orbit-core] SGP4 core unavailable; keeping the Keplerian+J2 propagator.', error);
      return null;
    },
  );
  return pending;
}

/** The core if it has finished loading, else null. Never starts a load. */
export function getLoadedOrbitCore(): OrbitCore | null {
  return loaded;
}

/** Notified once, when the core finishes loading. */
export function subscribeOrbitCore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Resolves the core, or null once `timeoutMs` passes first (the load carries on). */
export function orbitCoreWithin(timeoutMs: number): Promise<OrbitCore | null> {
  if (loaded) return Promise.resolve(loaded);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    void ensureOrbitCore().then((core) => {
      clearTimeout(timer);
      resolve(core);
    });
  });
}

/** Test hook: forget any loaded or pending core. */
export function resetOrbitCoreForTests(): void {
  pending = null;
  loaded = null;
  listeners.clear();
}
