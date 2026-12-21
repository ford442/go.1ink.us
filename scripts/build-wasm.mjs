// Builds the C++ packages with Emscripten and refreshes the prebuilt .wasm
// files the app (and `npm run build`) consume. Only needed after changing
// the C++: the prebuilt binaries are committed, so the JS build never
// requires Emscripten.
//
//   npm run build:wasm                 # every package
//   npm run build:wasm -- orbit-core   # just one (visual-core | orbit-core)
//
// Also leaves packages/<name>/build/compile_commands.json (and a
// packages/<name>/compile_commands.json symlink to it) for clangd.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = join(import.meta.dirname, '..');
// One Emscripten pin for every package; CI installs exactly this version.
const PINNED = readFileSync(join(ROOT, 'packages/visual-core/EMSDK_VERSION'), 'utf8').trim();

const PACKAGES = [
  { name: 'visual-core', artifact: 'visual_core.wasm', output: 'src/lib/visuals/wasm/visual-core.wasm' },
  { name: 'orbit-core', artifact: 'orbit_core.wasm', output: 'src/lib/orbitCore/orbit-core.wasm' },
];

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const requested = process.argv.slice(2);
const unknown = requested.filter((name) => !PACKAGES.some((pkg) => pkg.name === name));
if (unknown.length > 0) {
  console.error(`build:wasm: unknown package ${unknown.join(', ')} (expected ${PACKAGES.map((p) => p.name).join(' | ')})`);
  process.exit(1);
}
const selected = requested.length > 0 ? PACKAGES.filter((pkg) => requested.includes(pkg.name)) : PACKAGES;

const probe = spawnSync('emcc', ['--version'], { encoding: 'utf8' });
if (probe.error || probe.status !== 0) {
  console.error(
    [
      'build:wasm: emcc not found. Install and activate the Emscripten SDK first:',
      '',
      '  git clone https://github.com/emscripten-core/emsdk.git',
      `  ./emsdk/emsdk install ${PINNED} && ./emsdk/emsdk activate ${PINNED}`,
      '  source ./emsdk/emsdk_env.sh',
      '',
      'Only needed when changing packages/visual-core or packages/orbit-core: `npm run build`',
      'uses the committed .wasm files and never needs Emscripten.',
    ].join('\n'),
  );
  process.exit(1);
}

const version = /\b(\d+\.\d+\.\d+)\b/.exec(probe.stdout)?.[1];
if (version !== PINNED) {
  console.warn(
    `build:wasm: emcc ${version ?? '(unknown)'} differs from the pinned ${PINNED} ` +
      '(packages/visual-core/EMSDK_VERSION). The output will not be byte-identical ' +
      "to CI's, so the WASM workflow's freshness check will fail on a commit of it.",
  );
}

for (const pkg of selected) {
  const packageDir = join(ROOT, 'packages', pkg.name);
  const buildDir = join(packageDir, 'build');
  const output = join(ROOT, pkg.output);

  // The IDE-only native configure shares this build dir; CMake can't switch an
  // existing build tree to a different toolchain, so start that one over.
  const cache = join(buildDir, 'CMakeCache.txt');
  if (existsSync(cache) && !readFileSync(cache, 'utf8').includes('Emscripten.cmake')) {
    console.log(`build:wasm: replacing a native (non-Emscripten) build tree in packages/${pkg.name}/build`);
    rmSync(buildDir, { recursive: true, force: true });
  }

  run('emcmake', ['cmake', '-S', packageDir, '-B', buildDir, '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_EXPORT_COMPILE_COMMANDS=ON']);
  run('cmake', ['--build', buildDir]);
  copyFileSync(join(buildDir, pkg.artifact), output);

  // For tools that look for compile_commands.json beside the sources rather
  // than reading .clangd; gitignored, like the build dir it points into.
  const link = join(packageDir, 'compile_commands.json');
  rmSync(link, { force: true });
  try {
    symlinkSync(relative(packageDir, join(buildDir, 'compile_commands.json')), link);
  } catch {
    copyFileSync(join(buildDir, 'compile_commands.json'), link); // e.g. Windows without symlink rights
  }

  const bytes = readFileSync(output);
  console.log(
    `\nbuild:wasm: wrote ${relative(ROOT, output)} ` +
      `(${(statSync(output).size / 1024).toFixed(1)} KB raw, ${(gzipSync(bytes).length / 1024).toFixed(1)} KB gzip)`,
  );
}
