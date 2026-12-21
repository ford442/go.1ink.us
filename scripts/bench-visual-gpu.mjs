// Ambient-layer frame time per engine tier, in a real browser:
//
//   npm run build && npm run bench:visual-gpu
//   npm run bench:visual-gpu -- --headed --seconds=20 --god
//   npm run bench:visual-gpu -- --channel=chrome          # an installed Chrome
//   npm run bench:visual-gpu -- --swiftshader             # software Vulkan: checks the wiring, not speed
//
// Serves dist/ with `vite preview`, opens the hub in Full mode once per tier
// (`curator_visual_engine` = js, wasm, webgpu), moves the pointer so the
// particle network draws its pointer links, and reads the visuals worker's
// own frame statistics (VisualWorkerRuntime.takeStats, through Playwright's
// worker.evaluate): the interval
// between the shared loop's frames, and each layer's mean CPU time per tick.
//
// This is the measurement that decides whether WebGPU becomes the Full-mode
// default (DEFAULT_VISUAL_ENGINE_CEILING in src/lib/visuals/engineCeiling.ts).
// Run it headed on the mid-range machine in question: headless Chromium
// usually has no WebGPU adapter, or only a software one, and the script says
// so instead of reporting the WASM fallback's numbers as WebGPU's. Watch for
// two things: worker frame interval (lower and steadier wins; 16.7 ms is a
// 60 Hz display's floor) and the particle layer's tick cost.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;

const SECONDS = Number(option('seconds', '10'));
const PORT = Number(option('port', '4174'));
const TIERS = option('tiers', 'js,wasm,webgpu').split(',');
const GOD_MODE = flag('god');
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

if (!existsSync(join(root, 'dist/index.html'))) {
  console.error('dist/ is missing: run npm run build first.');
  process.exit(1);
}

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'pipe' });
const stopPreview = () => preview.kill();
process.on('exit', stopPreview);

async function waitForServer(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`vite preview did not start on ${url}`);
}

const base = `http://localhost:${PORT}`;
await waitForServer(base);

const browser = await chromium.launch({
  headless: !flag('headed'),
  channel: option('channel', undefined),
  executablePath: process.env.BENCH_CHROMIUM_PATH,
  // WebGPU in workers and on Linux is still behind flags in some Chromium builds.
  // --swiftshader: a software Vulkan adapter for machines without a GPU. The
  // app rejects software adapters, so the webgpu row then shows the fallback.
  args: flag('swiftshader')
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--enable-unsafe-swiftshader']
    : ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--ignore-gpu-blocklist'],
});

async function measureTier(tier) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /visuals worker/.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript((engine) => {
    localStorage.setItem('curator_perf', 'full');
    localStorage.setItem('curator_visual_engine', engine);
  }, tier);
  await page.goto(base);
  await page.waitForSelector('canvas[data-visual-engine]', { state: 'attached', timeout: 15_000 });
  if (GOD_MODE) {
    // God Mode isn't persisted; the Konami code toggles it (doubles the particle count).
    for (const key of KONAMI) await page.keyboard.press(key);
  }

  const adapter = await page.evaluate(async () => {
    const gpu = navigator.gpu;
    if (!gpu) return 'no navigator.gpu';
    const a = await gpu.requestAdapter().catch(() => null);
    if (!a) return 'no adapter';
    return `${a.info?.vendor || '?'} ${a.info?.architecture || ''}${a.info?.isFallbackAdapter ? ' (software fallback)' : ''}`.trim();
  });

  // Let the engines settle (the WebGPU probe resolves after first paint, then layers swap), then reset the counters.
  await page.waitForTimeout(3000);
  const worker = page.workers().find((w) => /visualWorker/.test(w.url()));
  const takeStats = () => worker?.evaluate(() => self.__visualRuntime?.takeStats() ?? null) ?? null;
  await takeStats();

  const end = Date.now() + SECONDS * 1000;
  let angle = 0;
  while (Date.now() < end) {
    angle += 0.15;
    await page.mouse.move(960 + Math.cos(angle) * 500, 540 + Math.sin(angle) * 300);
    await page.waitForTimeout(16);
  }
  const stats = await takeStats();
  await context.close();
  return { tier, adapter, stats, errors };
}

const results = [];
for (const tier of TIERS) results.push(await measureTier(tier));
await browser.close();
stopPreview();

console.log(`\n${SECONDS}s per tier, Full mode${GOD_MODE ? ', God Mode' : ''}, 1920x1080\n`);
console.log('tier'.padEnd(8), 'frames'.padStart(7), 'mean ms'.padStart(8), 'p95 ms'.padStart(8), '  layers (engine: mean tick ms)');
for (const { tier, stats } of results) {
  if (!stats) {
    console.log(tier.padEnd(8), 'no worker stats (no worker-backed layer ran)');
    continue;
  }
  const layers = stats.layers
    .filter((l) => l.ticks > 0)
    .map((l) => `${l.effect} ${l.engine}: ${l.meanTickMs.toFixed(3)}`)
    .join(', ');
  console.log(tier.padEnd(8), String(stats.frames).padStart(7), stats.meanFrameMs.toFixed(2).padStart(8), stats.p95FrameMs.toFixed(2).padStart(8), ` ${layers}`);
}

const gpu = results.find((r) => r.tier === 'webgpu');
if (gpu) {
  console.log(`\nWebGPU adapter: ${gpu.adapter}`);
  const onGpu = gpu.stats?.layers.filter((l) => l.engine === 'webgpu') ?? [];
  if (onGpu.length === 0) {
    console.log('WebGPU did not run: the webgpu row above measured its fallback. Run headed on a machine with a hardware adapter.');
  }
  for (const error of gpu.errors) console.log(`  ${error}`);
}
process.exit(0);
