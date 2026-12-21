import { useEffect, useSyncExternalStore } from 'react';
import type { OrbitCore } from '../lib/orbitCore/loadOrbitCore';
import { ensureOrbitCore, getLoadedOrbitCore, subscribeOrbitCore } from '../lib/orbitCore/orbitCoreStore';

/**
 * The SGP4 orbit core once it has loaded, else null. Starts the (one-off)
 * fetch only when `enabled` — pass `needsOrbitCore(projects)`, so a catalog
 * without a TLE orbit never downloads the `.wasm`. Until it arrives, and if it
 * never does, callers keep their Keplerian+J2 tracks.
 *
 * Import only from lazy chunks: the store references the `.wasm` asset.
 */
export default function useOrbitCore(enabled: boolean): OrbitCore | null {
  const core = useSyncExternalStore(subscribeOrbitCore, getLoadedOrbitCore, () => null);
  useEffect(() => {
    if (enabled) void ensureOrbitCore();
  }, [enabled]);
  return enabled ? core : null;
}
