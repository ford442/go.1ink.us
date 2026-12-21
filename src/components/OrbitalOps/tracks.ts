import { useMemo } from 'react';
import projectData from '../../data/projectData';
import useOrbitCore from '../../hooks/useOrbitCore';
import { needsOrbitCore, projectsToTracks, type OrbitalTrack } from '../../lib/orbitalOps';
import type { OrbitCore } from '../../lib/orbitCore/loadOrbitCore';

// The catalog is static, so its propagators are built once per model when
// this lazy chunk first needs them and shared by the panel and the
// constellation overlay: Keplerian+J2 straight away, SGP4 for TLE orbits once
// the orbit core has loaded.
const NEEDS_CORE = needsOrbitCore(projectData);
const KEPLERIAN_TRACKS = projectsToTracks(projectData);
const sgp4Tracks = new WeakMap<OrbitCore, OrbitalTrack[]>();

function tracksFor(core: OrbitCore | null): OrbitalTrack[] {
  if (!core) return KEPLERIAN_TRACKS;
  let tracks = sgp4Tracks.get(core);
  if (!tracks) {
    tracks = projectsToTracks(projectData, core);
    sgp4Tracks.set(core, tracks);
  }
  return tracks;
}

/** The catalog's orbital tracks; re-renders once when SGP4 becomes available. */
export function useOrbitalTracks(): OrbitalTrack[] {
  const core = useOrbitCore(NEEDS_CORE);
  return useMemo(() => tracksFor(core), [core]);
}

export const PROJECT_BY_ID = new Map(projectData.map((project) => [project.id, project]));
