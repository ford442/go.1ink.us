# orbit-core

C++20 SGP4/SDP4 propagator for Orbital Ops, compiled to WebAssembly with Emscripten. It replaces
the built-in Keplerian+J2 model (`src/ground/propagator.ts`) for catalog projects whose `orbit` is
a TLE. Orbits given as `elements` stay Keplerian, because they aren't TLE mean elements.

It is a port of the reference implementation of Vallado, Crawford, Hujsak and Kelso, "Revisiting
Spacetrack Report #3" (AIAA 2006-6753), with WGS-72 constants and the "improved" operation mode,
which is the configuration the published verification output was generated with. See `NOTICE` for
provenance. Every state in `test/tcppver.out` (33 satellites, 667 states, near-Earth and deep
space, resonant and decaying orbits) reproduces to within 2e-7 km and km/s, with the same error
codes, and `scripts/test-orbit-core-wasm.mjs` checks this on every `npm run test:unit`.

## How the app uses it

- `src/lib/orbitCore/` holds the adapter. `orbitCoreAbi.ts` mirrors `include/orbit_core.h`,
  `loadOrbitCore.ts` fetches and instantiates the module and checks the ABI, and
  `orbitCoreStore.ts` loads it once per page. The prebuilt `orbit-core.wasm` is committed.
- The `.wasm` only loads from lazy Orbital Ops code (the panel, the constellation overlays and
  the `passes`/`horizon` terminal commands), and only when the catalog has a TLE orbit
  (`needsOrbitCore`). It never enters the entry chunk, is never preloaded, and the service worker
  doesn't precache it. A runtime cache rule keeps it after first use.
- Tracks start on Keplerian+J2 and switch to SGP4 once the core arrives. If the core can't load,
  they stay on Keplerian+J2. Each track and pass row carries its `model`: SGP4 times are shown to
  the minute, and Keplerian ones stay rounded to 5 minutes and marked `≈`.
- Output is TEME. The ground module rotates it to Earth-fixed with the same IAU-82 GMST that
  SGP4 uses (polar motion is ignored).

## Building

You only need this when changing the C++. `npm run build` uses the committed
`src/lib/orbitCore/orbit-core.wasm`. The Emscripten pin is shared with visual-core
(`packages/visual-core/EMSDK_VERSION`).

```bash
# once: the version CI pins
git clone https://github.com/emscripten-core/emsdk.git
./emsdk/emsdk install 4.0.15 && ./emsdk/emsdk activate 4.0.15
source ./emsdk/emsdk_env.sh

# from the repo root: build this package only (or omit the name to build all), then commit the .wasm
npm run build:wasm -- orbit-core
npm run test:unit
```

The build is byte-for-byte deterministic for a given Emscripten version, so CI
(`.github/workflows/wasm.yml`) rebuilds it and fails if the committed binary is stale.

For an editor without Emscripten, `cmake -S packages/orbit-core -B packages/orbit-core/build`
writes the `compile_commands.json` that the repo-root `.clangd` points at for this package.

## ABI

`include/orbit_core.h` is the contract. A TLE goes in through a static input buffer
(`oc_tle_ptr`), and states come out through a static output buffer (`oc_out_ptr`, up to
`OC_MAX_BATCH` states of 6 doubles), so the host needs no allocator exports. The calls are
`oc_create_from_tle`, `oc_propagate` (one state, minutes from epoch, returning the reference's
error code), `oc_propagate_many` (evenly spaced states, with NaN for a failed sample) and
`oc_epoch_unix_ms`.

`src/lib/orbitCore/orbitCoreAbi.ts` mirrors the header by hand, and the test parses the header
and the CMake export list and fails on drift. For any incompatible change, bump `OC_ABI_VERSION`
in both places. A stale binary is then rejected at load time and Orbital Ops falls back to
Keplerian+J2. New exports also go in `ORBIT_CORE_EXPORTS` in `CMakeLists.txt`.

## Conventions

- Keep the reference's structure, names and operation order in `src/sgp4.cpp`. "Tidying" the
  arithmetic changes the last bits and can break the verification match. Build with
  `-ffp-contract=off`, since a fused multiply-add is a different rounding.
- No exceptions, RTTI, I/O or libc number parsing. `src/tle.cpp` has its own correctly rounded
  fixed-column reader.
- The accuracy that remains is the TLE's own, which degrades with age. The UI says so with the
  TLE's age in the footnote.
