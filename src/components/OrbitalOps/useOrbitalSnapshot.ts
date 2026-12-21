import { useMemo } from 'react';
import { lookAngleRows, modelNote, predictTrackPasses, type PassTableOptions } from '../../lib/orbitalOps';
import type { StationFrame } from '../../ground';
import { useOrbitalTracks } from './tracks';

/**
 * Look angles for every tracked node at `now`, plus the merged pass table and
 * the footnote its models call for. The pass search is the expensive half (a
 * 24h scan per track), so it only re-runs when the station or the tracks
 * change (the latter once, when SGP4 arrives) or the clock crosses a minute
 * boundary.
 */
export default function useOrbitalSnapshot(frame: StationFrame, now: number, passOptions: PassTableOptions = {}) {
  const { durationHours, maxRows, maxPerTrack } = passOptions;
  const minuteBucket = Math.floor(now / 60000);
  const tracks = useOrbitalTracks();

  const passes = useMemo(
    () => predictTrackPasses(frame, tracks, minuteBucket * 60000, { durationHours, maxRows, maxPerTrack }),
    [frame, tracks, minuteBucket, durationHours, maxRows, maxPerTrack],
  );
  const looks = useMemo(() => lookAngleRows(frame, tracks, now), [frame, tracks, now]);
  const note = useMemo(() => modelNote(tracks, minuteBucket * 60000), [tracks, minuteBucket]);

  return { tracks, passes, looks, note };
}
