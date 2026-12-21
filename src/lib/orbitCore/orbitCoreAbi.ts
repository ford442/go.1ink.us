/**
 * TypeScript mirror of packages/orbit-core/include/orbit_core.h. Hand-written
 * and pinned by scripts/test-orbit-core-wasm.mjs, which parses the header (and
 * the CMake export list) and fails on any drift.
 */
export const ORBIT_CORE_ABI_VERSION = 1;

/** Bytes reserved per TLE line in the input buffer (`oc_tle_ptr`), NUL included. */
export const OC_TLE_LINE_BYTES = 96;
/** Doubles per state: x y z (km), vx vy vz (km/s), TEME. */
export const OC_STATE_DOUBLES = 6;
/** Capacity of the output buffer (`oc_out_ptr`), in states. */
export const OC_MAX_BATCH = 2048;

/** `oc_propagate` result codes (the reference implementation's `satrec.error`). */
export const OC_RESULT = {
  OK: 0,
  MEAN_ECCENTRICITY: 1,
  MEAN_MOTION: 2,
  PERTURBED_ECCENTRICITY: 3,
  SEMI_LATUS_RECTUM: 4,
  DECAYED: 6,
  BAD_HANDLE: -1,
} as const;

/** Opaque `oc_handle` — a pointer into linear memory; 0 is NULL. */
export type OcHandle = number;

/** The exports `orbit-core.wasm` must provide; checked at instantiation. */
export interface OrbitCoreExports {
  memory: WebAssembly.Memory;
  /** Reactor-module constructor runner emitted by `--no-entry` builds; call once first. */
  _initialize?: () => void;
  oc_abi_version(): number;
  oc_tle_ptr(): number;
  oc_out_ptr(): number;
  oc_create_from_tle(line1Ptr: number, line2Ptr: number): OcHandle;
  oc_destroy(handle: OcHandle): void;
  oc_epoch_unix_ms(handle: OcHandle): number;
  oc_is_deep_space(handle: OcHandle): number;
  oc_propagate(handle: OcHandle, tsinceMin: number, outPtr: number): number;
  oc_propagate_many(handle: OcHandle, t0Min: number, stepMin: number, count: number, outPtr: number): number;
}

export const REQUIRED_ORBIT_CORE_FUNCTIONS = [
  'oc_abi_version',
  'oc_tle_ptr',
  'oc_out_ptr',
  'oc_create_from_tle',
  'oc_destroy',
  'oc_epoch_unix_ms',
  'oc_is_deep_space',
  'oc_propagate',
  'oc_propagate_many',
] as const satisfies readonly (keyof OrbitCoreExports)[];
