// Orbital Ops: the UI-facing glue between the project catalog and the
// framework-free ground module (src/ground/). Pure functions only — the
// panel, the constellation overlay, and the `passes`/`horizon` terminal
// commands all call into this, and scripts/test-orbital-ops.mjs covers it
// under Node.
//
// Imports the whole `../ground` barrel on purpose: this module is only ever
// reached through a lazy boundary (OrbitalOpsPanel, ConstellationOrbitalOverlay,
// or a dynamic import() from lib/commands/orbital.ts), so the propagator/pass
// code never lands in the entry chunk.
//
// Two propagation models: TLE orbits use SGP4 from the WASM orbit core
// (packages/orbit-core) once a caller has loaded it and passes it in;
// `elements` orbits, and TLEs before the core arrives or if it can't load,
// use the built-in Keplerian+J2 model. Every row carries its model, and only
// Keplerian times are rounded and marked approximate.
import {
  DEG2RAD,
  RAD2DEG,
  compassPoint,
  eciToEcef,
  evaluateConstellationVisibility,
  footprintAt,
  footprintFromEcef,
  footprintRing,
  gmst,
  keplerianPropagator,
  parseTle,
  predictPasses,
  sampleStates,
  tleToElements,
  type FootprintPoint,
  type GroundStation,
  type KeplerianElements,
  type SatellitePropagator,
  type StationFrame,
} from '../ground';
import { orbitValidationError, splitTle } from './validateOrbit';
// Type-only: the adapter (and its `.wasm` URL) stay out of this module's graph.
import type { OrbitCore } from './orbitCore/loadOrbitCore';
import type { Project, ProjectOrbit } from '../types';

/** Which propagator a track (and every time derived from it) uses. */
export type OrbitModel = 'sgp4' | 'keplerian';

/**
 * Shown under Keplerian+J2 predictions. That model is not SGP4, so its times
 * are rounded and labelled approximate rather than quoted to the minute.
 */
export const MODEL_DISCLAIMER = 'Keplerian+J2 model · times approximate (±several min), not SGP4';

/**
 * Shown under SGP4 predictions. The propagator reproduces the reference
 * implementation (Vallado et al. 2006) exactly, so the residual error is the
 * TLE's own, which grows with its age — hence the age `modelNote` appends.
 */
export const SGP4_NOTE = 'SGP4 model (WGS-72) · times to the minute · accuracy follows TLE age';

/** Shown when a table mixes both models. */
export const MIXED_MODEL_NOTE = 'SGP4 for TLE nodes · ≈ marks Keplerian+J2 estimates (±several min)';

/** Keplerian predicted times are rounded to this many minutes before display. */
export const APPROX_ROUND_MINUTES = 5;

/** A catalog project that carries an orbit, paired with its propagator. */
export interface OrbitalTrack {
  projectId: number;
  title: string;
  icon: string;
  accent: string | null;
  source: 'tle' | 'elements';
  model: OrbitModel;
  /** TLE epoch (ms) for SGP4 tracks, for the age note; null otherwise. */
  tleEpochMs: number | null;
  propagator: SatellitePropagator;
}

export interface PassRow {
  projectId: number;
  title: string;
  icon: string;
  start: Date;
  culmination: Date;
  end: Date;
  durationSec: number;
  maxElevationDeg: number;
  startAzimuthDeg: number;
  endAzimuthDeg: number;
  model: OrbitModel;
}

export interface LookRow {
  projectId: number;
  title: string;
  icon: string;
  azimuthDeg: number;
  elevationDeg: number;
  rangeKm: number;
  altitudeKm: number;
  visible: boolean;
}

export interface TrackFootprint {
  subSatellite: FootprintPoint;
  groundRadiusKm: number;
  ring: FootprintPoint[];
}

interface ModelledPropagator {
  propagator: SatellitePropagator;
  model: OrbitModel;
  tleEpochMs: number | null;
}

function buildPropagator(
  id: string,
  name: string,
  orbit: ProjectOrbit,
  core: OrbitCore | null,
): ModelledPropagator | null {
  try {
    if (orbit.tle !== undefined) {
      const parts = splitTle(orbit.tle);
      if (!parts) return null;
      // Keep the project's own id/title rather than the TLE's NORAD id/name
      // so every downstream row joins back to the catalog.
      const sgp4 = core?.propagator(id, name, parts.line1, parts.line2) ?? null;
      const satellite = sgp4 ? core?.satellite(parts.line1, parts.line2) : null;
      if (sgp4 && satellite) return { propagator: sgp4, model: 'sgp4', tleEpochMs: satellite.epochMs };
      const record = parseTle(parts.line1, parts.line2, parts.name ?? name);
      return { propagator: keplerianPropagator(id, name, tleToElements(record)), model: 'keplerian', tleEpochMs: null };
    }
    if (orbit.elements !== undefined) {
      const e = orbit.elements;
      const elements: KeplerianElements = {
        eccentricity: e.eccentricity,
        inclination: e.inclinationDeg * DEG2RAD,
        raan: e.raanDeg * DEG2RAD,
        argPerigee: e.argPerigeeDeg * DEG2RAD,
        meanAnomaly: e.meanAnomalyDeg * DEG2RAD,
        epoch: Date.parse(e.epoch),
      };
      if (e.meanMotionRevPerDay !== undefined) elements.meanMotionRevPerDay = e.meanMotionRevPerDay;
      if (e.semiMajorAxisKm !== undefined) elements.semiMajorAxisKm = e.semiMajorAxisKm;
      // Elements are not TLE mean elements, so SGP4 would misread them: these
      // always stay Keplerian.
      return { propagator: keplerianPropagator(id, name, elements), model: 'keplerian', tleEpochMs: null };
    }
  } catch {
    // Fall through: an unreadable orbit just leaves the project untracked.
  }
  return null;
}

/**
 * Turn a validated `orbit` payload into a propagator, or null when it can't
 * be read. With a loaded `core`, a TLE gets SGP4; otherwise (and for a TLE the
 * core rejects) it gets the Keplerian+J2 model.
 */
export function orbitToPropagator(
  id: string,
  name: string,
  orbit: ProjectOrbit,
  core: OrbitCore | null = null,
): SatellitePropagator | null {
  return buildPropagator(id, name, orbit, core)?.propagator ?? null;
}

function hasUsableOrbit(project: Project): project is Project & { orbit: ProjectOrbit } {
  return project.orbit != null && orbitValidationError(project.orbit) === null;
}

/** True when some project's orbit is a TLE, i.e. loading the SGP4 core would change anything. */
export function needsOrbitCore(projects: readonly Project[]): boolean {
  return projects.some((project) => hasUsableOrbit(project) && project.orbit.tle !== undefined);
}

/**
 * Projects → propagators. Projects without an orbit stay graph nodes only;
 * an orbit that fails validateOrbit is skipped too (the build's catalog
 * validation rejects those, but nothing checks them at runtime). Pass the
 * loaded orbit core to put TLE orbits on SGP4.
 */
export function projectsToTracks(projects: readonly Project[], core: OrbitCore | null = null): OrbitalTrack[] {
  const tracks: OrbitalTrack[] = [];
  for (const project of projects) {
    if (!hasUsableOrbit(project)) continue;
    const built = buildPropagator(String(project.id), project.title, project.orbit, core);
    if (!built) continue;
    tracks.push({
      projectId: project.id,
      title: project.title,
      icon: project.icon,
      accent: project.accent,
      source: project.orbit.tle !== undefined ? 'tle' : 'elements',
      model: built.model,
      tleEpochMs: built.tleEpochMs,
      propagator: built.propagator,
    });
  }
  return tracks;
}

/** Look a track up by project id or a case-insensitive title prefix. */
export function findTrack(tracks: readonly OrbitalTrack[], query: string): OrbitalTrack | null {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return null;
  const asId = Number(trimmed);
  if (Number.isInteger(asId)) {
    const byId = tracks.find((track) => track.projectId === asId);
    if (byId) return byId;
  }
  return tracks.find((track) => track.title.toLowerCase() === trimmed)
    ?? tracks.find((track) => track.title.toLowerCase().startsWith(trimmed))
    ?? null;
}

export interface PassTableOptions {
  durationHours?: number;
  /** Total rows to return across every track. */
  maxRows?: number;
  /** Cap per track so one low-inclination orbit can't fill the whole table. */
  maxPerTrack?: number;
}

/** The next passes for every track over a station, merged chronologically. */
export function predictTrackPasses(
  frame: StationFrame,
  tracks: readonly OrbitalTrack[],
  from: Date | number,
  options: PassTableOptions = {},
): PassRow[] {
  const durationHours = options.durationHours ?? 24;
  const maxRows = options.maxRows ?? 8;
  const maxPerTrack = options.maxPerTrack ?? 3;
  const rows: PassRow[] = [];

  for (const track of tracks) {
    const passes = predictPasses(frame, track.propagator, from, { durationHours, maxPasses: maxPerTrack });
    for (const pass of passes) {
      rows.push({
        projectId: track.projectId,
        title: track.title,
        icon: track.icon,
        start: pass.start,
        culmination: pass.culmination,
        end: pass.end,
        durationSec: pass.durationSec,
        maxElevationDeg: pass.maxElevationDeg,
        startAzimuthDeg: pass.startAzimuthDeg,
        endAzimuthDeg: pass.endAzimuthDeg,
        model: track.model,
      });
    }
  }

  rows.sort((a, b) => a.start.getTime() - b.start.getTime());
  return rows.slice(0, maxRows);
}

/** Current look angles (degrees) for every track, highest elevation first. */
export function lookAngleRows(
  frame: StationFrame,
  tracks: readonly OrbitalTrack[],
  at: Date | number,
): LookRow[] {
  const byId = new Map(tracks.map((track) => [String(track.projectId), track]));
  const results = evaluateConstellationVisibility(frame, tracks.map((track) => track.propagator), at);
  const rows: LookRow[] = [];
  for (const result of results) {
    const track = byId.get(result.id);
    if (!track) continue;
    rows.push({
      projectId: track.projectId,
      title: track.title,
      icon: track.icon,
      azimuthDeg: result.look.azimuth * RAD2DEG,
      elevationDeg: result.look.elevation * RAD2DEG,
      rangeKm: result.look.rangeKm,
      altitudeKm: result.altitudeKm,
      visible: result.visible,
    });
  }
  return rows.sort((a, b) => b.elevationDeg - a.elevationDeg);
}

/**
 * Sub-satellite point and coverage ring for one track. The ring uses the
 * station's own minimum elevation, so "station inside the ring" matches the
 * visibility test the pass table runs.
 */
export function trackFootprint(
  frame: StationFrame,
  track: OrbitalTrack,
  at: Date | number,
  segments = 72,
): TrackFootprint | null {
  const footprint = footprintAt(track.propagator, at, frame.minElevation);
  if (!footprint) return null;
  return {
    subSatellite: {
      latitudeDeg: footprint.subSatellite.latitude * RAD2DEG,
      longitudeDeg: footprint.subSatellite.longitude * RAD2DEG,
    },
    groundRadiusKm: footprint.groundRadiusKm,
    ring: footprintRing(footprint, segments),
  };
}

/**
 * Sub-satellite points from `from` forward, for drawing a ground track. Split
 * into segments wherever the track crosses the antimeridian so a flat map
 * doesn't draw a line straight across the whole world.
 */
export function groundTrack(
  track: OrbitalTrack,
  from: Date | number,
  minutes = 95,
  stepSec = 60,
): FootprintPoint[][] {
  const startMs = typeof from === 'number' ? from : from.getTime();
  const segments: FootprintPoint[][] = [];
  let current: FootprintPoint[] = [];
  let previousLon: number | null = null;

  // One batch call when the propagator has one (SGP4 crosses into the core once).
  const count = Math.floor((minutes * 60) / stepSec) + 1;
  const states = sampleStates(track.propagator, startMs, stepSec * 1000, count);
  for (let i = 0; i < count; i += 1) {
    const state = states[i];
    if (!state) continue;
    const ms = startMs + i * stepSec * 1000;
    const footprint = footprintFromEcef(eciToEcef(state.position, gmst(ms)));
    const point = {
      latitudeDeg: footprint.subSatellite.latitude * RAD2DEG,
      longitudeDeg: footprint.subSatellite.longitude * RAD2DEG,
    };
    if (previousLon !== null && Math.abs(point.longitudeDeg - previousLon) > 180) {
      if (current.length > 1) segments.push(current);
      current = [];
    }
    current.push(point);
    previousLon = point.longitudeDeg;
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

/** Split a lat/lon ring at antimeridian crossings (same rule as groundTrack). */
export function splitAtAntimeridian(points: readonly FootprintPoint[]): FootprintPoint[][] {
  const segments: FootprintPoint[][] = [];
  let current: FootprintPoint[] = [];
  for (const point of points) {
    const last = current[current.length - 1];
    if (last && Math.abs(point.longitudeDeg - last.longitudeDeg) > 180) {
      if (current.length > 1) segments.push(current);
      current = [];
    }
    current.push(point);
  }
  if (current.length > 1) segments.push(current);
  return segments;
}

/** Round to the nearest APPROX_ROUND_MINUTES so displayed times don't overstate precision. */
export function roundToApprox(date: Date | number, minutes = APPROX_ROUND_MINUTES): Date {
  const ms = typeof date === 'number' ? date : date.getTime();
  const step = minutes * 60000;
  return new Date(Math.round(ms / step) * step);
}

/** "≈14:35" in the viewer's (or a given) time zone, rounded per roundToApprox. */
export function formatApproxClock(date: Date | number, timeZone?: string): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  });
  return `≈${formatter.format(roundToApprox(date))}`;
}

function minuteClock(date: Date | number, timeZone?: string): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  });
  return formatter.format(roundToApprox(date, 1));
}

/** "14:37" for SGP4 (nearest minute), "≈14:35" for Keplerian (see formatApproxClock). */
export function formatPassClock(date: Date | number, model: OrbitModel, timeZone?: string): string {
  return model === 'sgp4' ? minuteClock(date, timeZone) : formatApproxClock(date, timeZone);
}

/** "in ≈2h 15m" / "in ≈10m" / "now", rounded to the same step as the clock. */
export function formatApproxCountdown(target: Date | number, now: Date | number): string {
  const targetMs = typeof target === 'number' ? target : target.getTime();
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const minutes = Math.round((targetMs - nowMs) / 60000 / APPROX_ROUND_MINUTES) * APPROX_ROUND_MINUTES;
  if (minutes <= 0) return 'now';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `in ≈${rest}m`;
  return rest === 0 ? `in ≈${hours}h` : `in ≈${hours}h ${rest}m`;
}

/** SGP4: "in 2h 17m" / "in <1m" / "now"; Keplerian: formatApproxCountdown. */
export function formatPassCountdown(target: Date | number, now: Date | number, model: OrbitModel): string {
  if (model !== 'sgp4') return formatApproxCountdown(target, now);
  const targetMs = typeof target === 'number' ? target : target.getTime();
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const deltaMs = targetMs - nowMs;
  if (deltaMs <= 0) return 'now';
  const minutes = Math.round(deltaMs / 60000);
  if (minutes === 0) return 'in <1m';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `in ${rest}m`;
  return rest === 0 ? `in ${hours}h` : `in ${hours}h ${rest}m`;
}

export function formatDurationMinutes(durationSec: number, model: OrbitModel = 'keplerian'): string {
  const minutes = Math.max(1, Math.round(durationSec / 60));
  return model === 'sgp4' ? `${minutes} min` : `~${minutes} min`;
}

/**
 * The footnote for a set of tracks: the Keplerian disclaimer, the SGP4 note
 * with the oldest TLE's age, or the mixed-model note.
 */
export function modelNote(tracks: readonly Pick<OrbitalTrack, 'model' | 'tleEpochMs'>[], now: Date | number): string {
  const sgp4 = tracks.filter((track) => track.model === 'sgp4');
  if (sgp4.length === 0) return MODEL_DISCLAIMER;
  if (sgp4.length < tracks.length) return MIXED_MODEL_NOTE;
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const oldestEpoch = Math.min(...sgp4.map((track) => track.tleEpochMs ?? nowMs));
  const ageDays = Math.max(0, Math.floor((nowMs - oldestEpoch) / 86400000));
  return `${SGP4_NOTE} · TLE ${ageDays} d old`;
}

function pad(text: string, width: number): string {
  return text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length);
}

export interface ReportOptions {
  timeZone?: string;
  /** Footnote; defaults to the one the rows' models call for (see modelNote). */
  note?: string;
}

function notesForRows(rows: readonly PassRow[]): string {
  const models = new Set(rows.map((row) => row.model));
  if (models.size > 1) return MIXED_MODEL_NOTE;
  return models.has('sgp4') ? SGP4_NOTE : MODEL_DISCLAIMER;
}

/** Terminal text for `passes`. */
export function formatPassesReport(
  station: GroundStation,
  rows: readonly PassRow[],
  now: Date | number,
  options: ReportOptions = {},
): string {
  const header = [
    `PASS TABLE · ${station.name.toUpperCase()} · MIN_EL ${station.minElevationDeg}°`,
    '----------------------------------------------',
  ];
  const note = options.note ?? notesForRows(rows);
  if (rows.length === 0) {
    return [...header, 'No passes above the station horizon in the next 24h.', '', note].join('\n');
  }
  const lines = rows.map((row) => [
    pad(row.title.toUpperCase(), 14),
    pad(formatPassClock(row.start, row.model, options.timeZone), 7),
    pad(formatPassCountdown(row.start, now, row.model), 12),
    pad(`MAX ${Math.round(row.maxElevationDeg)}°`, 8),
    `${compassPoint(row.startAzimuthDeg)}→${compassPoint(row.endAzimuthDeg)}`,
    ` ${formatDurationMinutes(row.durationSec, row.model)}`,
  ].join(' '));
  return [...header, ...lines, '', note].join('\n');
}

/** Terminal text for `horizon`. */
export function formatHorizonReport(station: GroundStation, rows: readonly LookRow[]): string {
  const header = [
    `HORIZON · ${station.name.toUpperCase()} · MIN_EL ${station.minElevationDeg}°`,
    '----------------------------------------------',
  ];
  if (rows.length === 0) return [...header, 'No tracked satellites.'].join('\n');
  const lines = rows.map((row) => [
    row.visible ? '▲' : '·',
    pad(row.title.toUpperCase(), 14),
    pad(`EL ${row.elevationDeg.toFixed(0)}°`, 8),
    pad(`AZ ${row.azimuthDeg.toFixed(0)}° ${compassPoint(row.azimuthDeg)}`, 12),
    `RNG ${Math.round(row.rangeKm)} km`,
  ].join(' '));
  const visibleCount = rows.filter((row) => row.visible).length;
  return [...header, ...lines, '', `${visibleCount}/${rows.length} above horizon.`].join('\n');
}
