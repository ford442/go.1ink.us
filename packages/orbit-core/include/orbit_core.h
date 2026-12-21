/*
 * orbit-core: C API for the SGP4/SDP4 propagator behind Orbital Ops.
 *
 * A port of the reference SGP4 of Vallado, Crawford, Hujsak and Kelso,
 * "Revisiting Spacetrack Report #3" (AIAA 2006-6753), with WGS-72 constants
 * and the "improved" operation mode — the combination its published
 * verification output (SGP4-VER.TLE / tcppver.out) was generated with. See
 * packages/orbit-core/NOTICE for provenance.
 *
 * Every constant below is mirrored in src/lib/orbitCore/orbitCoreAbi.ts;
 * scripts/test-orbit-core-wasm.mjs parses this header and fails if the two
 * drift. Bump OC_ABI_VERSION on any incompatible change to the functions,
 * error codes, or buffer layouts.
 */
#ifndef ORBIT_CORE_H
#define ORBIT_CORE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#if defined(__EMSCRIPTEN__) || defined(__wasm__)
#define OC_API __attribute__((used, visibility("default")))
#else
#define OC_API
#endif

#define OC_ABI_VERSION 1u

/*
 * Bytes reserved per TLE line in the input buffer (oc_tle_ptr). A line is
 * ASCII, at most OC_TLE_LINE_BYTES - 1 characters, NUL-terminated; columns
 * past 69 (checksum) are ignored.
 */
#define OC_TLE_LINE_BYTES 96u

/* Doubles per propagated state: x y z (km) then vx vy vz (km/s), TEME frame. */
#define OC_STATE_DOUBLES 6u

/* Capacity of the output buffer (oc_out_ptr), in states. */
#define OC_MAX_BATCH 2048u

/*
 * Result codes of oc_propagate (the reference implementation's satrec.error).
 * OC_ERR_DECAYED still writes a state — the reference does too — but the
 * radius is below one Earth radius, so callers should treat it as no state.
 */
#define OC_OK 0
#define OC_ERR_MEAN_ECCENTRICITY 1  /* mean eccentricity outside [0, 1) */
#define OC_ERR_MEAN_MOTION 2        /* mean motion not positive */
#define OC_ERR_PERTURBED_ECCENTRICITY 3 /* deep-space perturbed eccentricity outside [0, 1] */
#define OC_ERR_SEMI_LATUS_RECTUM 4  /* semi-latus rectum negative */
#define OC_ERR_DECAYED 6            /* radius below 1 Earth radius: decayed */
#define OC_ERR_BAD_HANDLE (-1)

typedef struct oc_satellite_s* oc_handle;

OC_API uint32_t oc_abi_version(void);

/*
 * Static scratch buffers for hosts (WebAssembly) that cannot hand the module
 * their own memory. oc_tle_ptr() is 2 * OC_TLE_LINE_BYTES: line 1 at offset 0,
 * line 2 at OC_TLE_LINE_BYTES. oc_out_ptr() holds OC_MAX_BATCH states of
 * OC_STATE_DOUBLES doubles (8-byte aligned). Native callers may pass any
 * buffers of their own instead.
 */
OC_API char* oc_tle_ptr(void);
OC_API double* oc_out_ptr(void);

/*
 * Parse a TLE (fixed columns, checksum not enforced, as the reference does)
 * and initialise SGP4/SDP4. Returns NULL when a field cannot be read or
 * allocation fails. A TLE that parses but whose elements are unusable still
 * yields a handle: oc_propagate reports the error, exactly as the reference
 * sgp4init/sgp4 pair does.
 */
OC_API oc_handle oc_create_from_tle(const char* line1, const char* line2);
OC_API void oc_destroy(oc_handle handle);

/* TLE epoch as milliseconds since 1970-01-01T00:00:00Z (UTC, no leap seconds). */
OC_API double oc_epoch_unix_ms(oc_handle handle);
/* Deep-space (SDP4) path: orbital period of 225 minutes or more. */
OC_API int32_t oc_is_deep_space(oc_handle handle);

/*
 * State at `tsince_min` minutes from the TLE epoch, written to out[0..5].
 * Returns an OC_OK / OC_ERR_* code. On any code other than OC_OK and
 * OC_ERR_DECAYED, out is filled with NaN.
 */
OC_API int32_t oc_propagate(oc_handle handle, double tsince_min, double* out);

/*
 * `count` states at t0_min, t0_min + step_min, ... (count is clamped to
 * OC_MAX_BATCH), written consecutively to out. A sample that fails (any code
 * but OC_OK) is filled with NaN; the rest are unaffected. Returns the number
 * of samples that succeeded.
 */
OC_API uint32_t oc_propagate_many(oc_handle handle, double t0_min, double step_min, uint32_t count, double* out);

#ifdef __cplusplus
} /* extern "C" */
#endif

#endif /* ORBIT_CORE_H */
