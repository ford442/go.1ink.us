# orbit-core: SGP4/SDP4 propagator for Orbital Ops, compiled to WebAssembly.
#
#   WASM (what ships):   npm run build:wasm            (all packages)
#                        npm run build:wasm -- orbit-core
#                        (= emcmake cmake -S packages/orbit-core -B packages/orbit-core/build
#                             -DCMAKE_EXPORT_COMPILE_COMMANDS=ON && cmake --build packages/orbit-core/build)
#   Native (IDE only):   cmake -S packages/orbit-core -B packages/orbit-core/build
#                        Builds a static library with the host compiler so clangd gets a
#                        compile_commands.json without an Emscripten install.
#
# Kept separate from packages/visual-core so the visuals .wasm (Full mode only) and this one
# (Orbital Ops only) are fetched independently and neither grows the other.
cmake_minimum_required(VERSION 3.20)
project(orbit_core LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release CACHE STRING "Build type" FORCE)
endif()

set(ORBIT_CORE_SOURCES
  src/api.cpp
  src/sgp4.cpp
  src/tle.cpp
)

# Keep in sync with include/orbit_core.h.
set(ORBIT_CORE_EXPORTS
  _oc_abi_version
  _oc_tle_ptr
  _oc_out_ptr
  _oc_create_from_tle
  _oc_destroy
  _oc_epoch_unix_ms
  _oc_is_deep_space
  _oc_propagate
  _oc_propagate_many
)
list(JOIN ORBIT_CORE_EXPORTS "," ORBIT_CORE_EXPORTS_CSV)

if(EMSCRIPTEN)
  # See packages/visual-core/CMakeLists.txt: spell out em++'s implicit target and sysroot so
  # compile_commands.json is self-describing for clangd, without changing the output.
  set(CMAKE_CXX_USE_RESPONSE_FILE_FOR_INCLUDES OFF)
  add_executable(orbit_core ${ORBIT_CORE_SOURCES})
  set_target_properties(orbit_core PROPERTIES SUFFIX ".wasm")
  target_compile_options(orbit_core PRIVATE
    --target=wasm32-unknown-emscripten
    "--sysroot=${EMSCRIPTEN_SYSROOT}"
    -Werror
  )
  target_link_options(orbit_core PRIVATE
    -O3
    # Reactor module, no Emscripten JS glue: src/lib/orbitCore/loadOrbitCore.ts instantiates
    # the .wasm directly. Its one import is env.emscripten_notify_memory_growth.
    --no-entry
    -sSTANDALONE_WASM=1
    -sFILESYSTEM=0
    -sMALLOC=emmalloc
    -sALLOW_MEMORY_GROWTH=1
    -sINITIAL_MEMORY=1MB
    -sSTACK_SIZE=64KB
    -sERROR_ON_UNDEFINED_SYMBOLS=1
    "-sEXPORTED_FUNCTIONS=${ORBIT_CORE_EXPORTS_CSV}"
  )
else()
  add_library(orbit_core STATIC ${ORBIT_CORE_SOURCES})
endif()

target_include_directories(orbit_core PRIVATE include)
target_compile_options(orbit_core PRIVATE
  -fno-exceptions
  -fno-rtti
  # The reference's verification output only reproduces if a*b+c stays two
  # roundings. WebAssembly has no fused multiply-add, but a native build on
  # e.g. aarch64 would contract by default.
  -ffp-contract=off
  -Wall
  -Wextra
  -Wpedantic
  -Wshadow
)
