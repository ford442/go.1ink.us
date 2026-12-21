// extern "C" surface over Satrec. Handles are opaque pointers; every entry
// point tolerates NULL so a stale or failed handle on the JS side can't fault
// the module.
#include <cmath>
#include <new>

#include "orbit_core.h"
#include "sgp4.h"
#include "tle.h"

struct oc_satellite_s {
  oc::Satrec satrec;
  double epochUnixMs;
};

namespace {

// Host-facing scratch: TLE text in, states out. Static so a WebAssembly host
// needs no allocator exports; 8-byte alignment for Float64Array views.
alignas(8) char gTle[2 * OC_TLE_LINE_BYTES];
alignas(8) double gOut[OC_MAX_BATCH * OC_STATE_DOUBLES];

void fillNaN(double* out) {
  for (unsigned i = 0; i < OC_STATE_DOUBLES; ++i) out[i] = NAN;
}

int32_t propagateInto(oc_handle handle, double tsince, double* out) {
  if (handle == nullptr || out == nullptr) {
    if (out != nullptr) fillNaN(out);
    return OC_ERR_BAD_HANDLE;
  }
  double r[3];
  double v[3];
  const int error = oc::sgp4(handle->satrec, tsince, r, v);
  if (error != OC_OK && error != OC_ERR_DECAYED) {
    fillNaN(out);
    return error;
  }
  out[0] = r[0];
  out[1] = r[1];
  out[2] = r[2];
  out[3] = v[0];
  out[4] = v[1];
  out[5] = v[2];
  return error;
}

}  // namespace

extern "C" {

OC_API uint32_t oc_abi_version(void) { return OC_ABI_VERSION; }

OC_API char* oc_tle_ptr(void) { return gTle; }

OC_API double* oc_out_ptr(void) { return gOut; }

OC_API oc_handle oc_create_from_tle(const char* line1, const char* line2) {
  oc::TleFields fields{};
  if (!oc::parseTle(line1, line2, fields)) return nullptr;

  oc_handle handle = new (std::nothrow) oc_satellite_s();
  if (handle == nullptr) return nullptr;

  const double jd = oc::tleEpochJulian(fields.epochYear, fields.epochDays);
  handle->epochUnixMs = oc::tleEpochUnixMs(fields.epochYear, fields.epochDays);
  oc::sgp4init(jd - 2433281.5, fields.bstar, fields.ecco, fields.argpo, fields.inclo, fields.mo,
               fields.no_kozai, fields.nodeo, handle->satrec);
  handle->satrec.jdsatepoch = jd;
  return handle;
}

OC_API void oc_destroy(oc_handle handle) { delete handle; }

OC_API double oc_epoch_unix_ms(oc_handle handle) { return handle ? handle->epochUnixMs : NAN; }

OC_API int32_t oc_is_deep_space(oc_handle handle) {
  return handle && handle->satrec.method == 'd' ? 1 : 0;
}

OC_API int32_t oc_propagate(oc_handle handle, double tsince_min, double* out) {
  return propagateInto(handle, tsince_min, out);
}

OC_API uint32_t oc_propagate_many(oc_handle handle, double t0_min, double step_min, uint32_t count,
                                  double* out) {
  if (out == nullptr) return 0;
  if (count > OC_MAX_BATCH) count = OC_MAX_BATCH;
  uint32_t ok = 0;
  for (uint32_t i = 0; i < count; ++i) {
    double* state = out + static_cast<size_t>(i) * OC_STATE_DOUBLES;
    // t0 + i * step rather than accumulating, so sample i is bit-identical to
    // a single oc_propagate at the same time.
    const double t = t0_min + static_cast<double>(i) * step_min;
    if (propagateInto(handle, t, state) == OC_OK) {
      ++ok;
    } else {
      fillNaN(state);
    }
  }
  return ok;
}

}  // extern "C"
