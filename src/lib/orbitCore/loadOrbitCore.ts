import type { OrbitState, SatellitePropagator } from '../../ground/propagator';
import {
  OC_MAX_BATCH,
  OC_RESULT,
  OC_STATE_DOUBLES,
  OC_TLE_LINE_BYTES,
  ORBIT_CORE_ABI_VERSION,
  REQUIRED_ORBIT_CORE_FUNCTIONS,
  type OcHandle,
  type OrbitCoreExports,
} from './orbitCoreAbi';

/** One `oc_propagate` result: the reference code and, when usable, the TEME state. */
export interface Sgp4Result {
  /** An `OC_RESULT` value. */
  code: number;
  /** Null for every code except `OC_RESULT.OK`. */
  state: OrbitState | null;
}

/** A TLE initialised in the core. Times are minutes from the TLE epoch, as SGP4 takes them. */
export interface Sgp4Satellite {
  /** TLE epoch, ms since 1970 (UTC). */
  readonly epochMs: number;
  /** Period of 225 minutes or more: the SDP4 (deep-space) branch. */
  readonly deepSpace: boolean;
  propagateMinutes(tsinceMin: number): Sgp4Result;
  /** `count` states at t0, t0 + step, …; a sample that fails is null. */
  propagateManyMinutes(t0Min: number, stepMin: number, count: number): (OrbitState | null)[];
}

/** A loaded, ABI-checked orbit core. */
export interface OrbitCore {
  /**
   * The satellite for a TLE, or null when the core can't read it. Memoized
   * per line pair, so repeated calls share one handle (the core's deep-space
   * integrator state is a cache, so sharing never changes a result).
   */
  satellite(line1: string, line2: string): Sgp4Satellite | null;
  /** A `SatellitePropagator` over `satellite(line1, line2)`, or null. */
  propagator(id: string, name: string, line1: string, line2: string): SatellitePropagator | null;
}

/**
 * The module's only import. Standalone Emscripten builds with memory growth
 * call it after `memory.grow`; nothing to do here because every read
 * re-checks the buffer before building a view.
 */
const IMPORTS: WebAssembly.Imports = {
  env: {
    emscripten_notify_memory_growth: () => {},
  },
};

/** Where Vite emits the prebuilt core: a hashed asset outside the modulePreload graph. */
export function orbitCoreUrl(): URL {
  return new URL('./orbit-core.wasm', import.meta.url);
}

function toState(view: Float64Array, offset: number): OrbitState {
  return {
    position: { x: view[offset]!, y: view[offset + 1]!, z: view[offset + 2]! },
    velocityKmS: { x: view[offset + 3]!, y: view[offset + 4]!, z: view[offset + 5]! },
  };
}

/** Validates an instantiated `orbit-core.wasm` and wraps it. Throws on a missing export or ABI mismatch. */
export function createOrbitCore(instance: WebAssembly.Instance): OrbitCore {
  const raw = instance.exports as Record<string, unknown>;
  if (!(raw.memory instanceof WebAssembly.Memory)) {
    throw new Error('orbit core: missing exported memory');
  }
  for (const name of REQUIRED_ORBIT_CORE_FUNCTIONS) {
    if (typeof raw[name] !== 'function') throw new Error(`orbit core: missing export ${name}`);
  }
  // Checked field by field above; the export object's shape can't be narrowed any other way.
  const core = raw as unknown as OrbitCoreExports;

  const abi = core.oc_abi_version();
  if (abi !== ORBIT_CORE_ABI_VERSION) {
    throw new Error(`orbit core: ABI ${abi}, adapter expects ${ORBIT_CORE_ABI_VERSION}; rebuild with npm run build:wasm`);
  }
  core._initialize?.();

  const tlePtr = core.oc_tle_ptr();
  const outPtr = core.oc_out_ptr();
  let out = new Float64Array(core.memory.buffer, outPtr, OC_MAX_BATCH * OC_STATE_DOUBLES);
  // `create` allocates and may grow memory, which detaches earlier views.
  const outView = (): Float64Array => {
    if (out.buffer !== core.memory.buffer) {
      out = new Float64Array(core.memory.buffer, outPtr, OC_MAX_BATCH * OC_STATE_DOUBLES);
    }
    return out;
  };

  /** ASCII into the input buffer, NUL-terminated. False for a line the core can't take. */
  function writeLine(line: string, offset: number): boolean {
    if (line.length >= OC_TLE_LINE_BYTES) return false;
    const bytes = new Uint8Array(core.memory.buffer, tlePtr + offset, OC_TLE_LINE_BYTES);
    for (let i = 0; i < line.length; i += 1) {
      const code = line.charCodeAt(i);
      if (code > 0x7e || code < 0x20) return false;
      bytes[i] = code;
    }
    bytes[line.length] = 0;
    return true;
  }

  function wrap(handle: OcHandle): Sgp4Satellite {
    return {
      epochMs: core.oc_epoch_unix_ms(handle),
      deepSpace: core.oc_is_deep_space(handle) !== 0,
      propagateMinutes(tsinceMin) {
        const code = core.oc_propagate(handle, tsinceMin, outPtr);
        return { code, state: code === OC_RESULT.OK ? toState(outView(), 0) : null };
      },
      propagateManyMinutes(t0Min, stepMin, count) {
        const states: (OrbitState | null)[] = [];
        const total = Math.max(0, Math.floor(count));
        for (let done = 0; done < total; done += OC_MAX_BATCH) {
          const chunk = Math.min(OC_MAX_BATCH, total - done);
          core.oc_propagate_many(handle, t0Min + done * stepMin, stepMin, chunk, outPtr);
          const view = outView();
          for (let i = 0; i < chunk; i += 1) {
            const offset = i * OC_STATE_DOUBLES;
            // The core NaN-fills a sample that failed.
            states.push(Number.isNaN(view[offset]!) ? null : toState(view, offset));
          }
        }
        return states;
      },
    };
  }

  const satellites = new Map<string, Sgp4Satellite | null>();

  function satellite(line1: string, line2: string): Sgp4Satellite | null {
    const key = `${line1}\n${line2}`;
    const cached = satellites.get(key);
    if (cached !== undefined) return cached;
    let result: Sgp4Satellite | null = null;
    if (writeLine(line1.trim(), 0) && writeLine(line2.trim(), OC_TLE_LINE_BYTES)) {
      const handle = core.oc_create_from_tle(tlePtr, tlePtr + OC_TLE_LINE_BYTES);
      if (handle !== 0) result = wrap(handle);
    }
    satellites.set(key, result);
    return result;
  }

  return {
    satellite,
    propagator(id, name, line1, line2) {
      const sat = satellite(line1, line2);
      if (!sat) return null;
      const toMinutes = (ms: number) => (ms - sat.epochMs) / 60000;
      return {
        id,
        name,
        propagate(date) {
          const ms = typeof date === 'number' ? date : date.getTime();
          return sat.propagateMinutes(toMinutes(ms)).state;
        },
        propagateMany(fromMs, stepMs, count) {
          return sat.propagateManyMinutes(toMinutes(fromMs), stepMs / 60000, count);
        },
      };
    },
  };
}

export async function instantiateOrbitCore(bytes: BufferSource): Promise<OrbitCore> {
  const { instance } = await WebAssembly.instantiate(bytes, IMPORTS);
  return createOrbitCore(instance);
}

/**
 * Fetches and instantiates the core. Prefers streaming compilation, and falls
 * back to compiling from an ArrayBuffer when a static host serves the file
 * without `Content-Type: application/wasm`.
 */
export async function loadOrbitCore(
  url: URL | string = orbitCoreUrl(),
  fetchImpl: typeof fetch = fetch,
): Promise<OrbitCore> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`orbit core: HTTP ${response.status} fetching ${String(url)}`);

  if (typeof WebAssembly.instantiateStreaming === 'function') {
    const fallback = response.clone();
    let streamed: WebAssembly.WebAssemblyInstantiatedSource;
    try {
      streamed = await WebAssembly.instantiateStreaming(response, IMPORTS);
    } catch {
      return instantiateOrbitCore(await fallback.arrayBuffer());
    }
    // Outside the try: an ABI mismatch is a real error, not a reason to re-compile.
    return createOrbitCore(streamed.instance);
  }
  return instantiateOrbitCore(await response.arrayBuffer());
}
