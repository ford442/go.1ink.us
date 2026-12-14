import { test, expect, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('curator_booted', 'true');
  });
});

test('home page renders project cards', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#project-grid [id^="project-card-"]').first()).toBeVisible();
  await expect(page.locator('#project-grid [id^="project-card-"]')).not.toHaveCount(0);
});

test('home page serves its viewport and branded icon', async ({ page, request }) => {
  await page.goto('/');
  await expect(page.locator('meta[name="viewport"]')).toHaveCount(1);
  const icon = page.locator('link[rel="icon"]');
  await expect(icon).toHaveAttribute('href', '/pwa/icon-192.png');
  const response = await request.get('/pwa/icon-192.png');
  expect(response.ok()).toBeTruthy();
  expect(response.headers()['content-type']).toContain('image/png');
});

test('search filters the project list', async ({ page }) => {
  await page.goto('/');
  const search = page.getByPlaceholder('Search projects, tags, tech...');
  await search.fill('Hyphon');
  await expect(page.locator('#project-grid [id^="project-card-"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'View details for Hyphon' })).toBeVisible();
});

test('deep link query param filters projects', async ({ page }) => {
  await page.goto('/?q=Pixelocity');
  await expect(page.locator('#project-grid [id^="project-card-"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'View details for Pixelocity' })).toBeVisible();
});

test('share link ?ids= applies favorites filter', async ({ page }) => {
  await page.goto('/?ids=1,4,9');
  await expect(page.locator('#project-grid [id^="project-card-"]')).toHaveCount(3, { timeout: 10_000 });
  await expect(page.locator('#project-card-1')).toBeVisible();
  await expect(page.locator('#project-card-4')).toBeVisible();
  await expect(page.locator('#project-card-9')).toBeVisible();
});

test('offline shows banner and cached catalog after SW install', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('#project-grid [id^="project-card-"]').first()).toBeVisible();
  await page.waitForFunction(
    () => navigator.serviceWorker?.controller != null,
    { timeout: 20_000 },
  );
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByText(/OFFLINE PROTOCOL/i)).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#project-grid [id^="project-card-"]').first()).toBeVisible({ timeout: 10_000 });
});

test('lite-mode quick view bypasses warp, traps focus, and restores scrolling', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('curator_perf', 'lite'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-perf', 'lite');
  await page.getByRole('button', { name: /View details for/i }).first().click();
  const dialog = page.getByRole('dialog');
  const closeButton = page.getByRole('button', { name: 'Close modal' });
  await expect(page.locator('.animate-warp-speed')).toHaveCount(0);
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await expect(closeButton.first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await closeButton.click();
  await expect(closeButton).not.toBeVisible();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('quick view exposes related systems, source, and patch notes', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('curator_perf', 'lite'));
  await page.goto('/?q=Cave%20Crystals');
  await page.getByRole('button', { name: 'View details for Cave Crystals' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Related Systems' })).toBeVisible();
  const sourceLink = dialog.getByRole('link', { name: /View Source/i });
  await expect(sourceLink).toHaveAttribute('href', 'https://github.com/ford442/cave_crystals');
  await expect(sourceLink).toHaveAttribute('target', '_blank');
  await expect(sourceLink).toHaveAttribute('rel', 'noopener noreferrer');

  const patchNotes = dialog.getByText('Patch Notes');
  await patchNotes.click();
  await expect(dialog.getByText(/campaign catalog/i)).toBeVisible();

  await dialog.getByRole('button', { name: 'Open related project Candy World' }).click();
  await expect(dialog.getByRole('heading', { name: 'Candy World' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Open related project Cave Crystals' })).toBeVisible();
});

test('theme, CRT, and Matrix settings persist across reload', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('curator_theme', 'purple');
    localStorage.setItem('curator_crt', 'true');
    localStorage.setItem('curator_matrix', 'true');
    localStorage.setItem('curator_perf', 'full');
  });
  await page.goto('/');

  const assertPersistedEffects = async () => {
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'purple');
    await expect(page.locator('.crt-scanlines')).toBeAttached();
    await expect(page.locator('canvas.fixed.inset-0.w-full.h-full.pointer-events-none.z-0')).toBeAttached({ timeout: 10_000 });
  };

  await assertPersistedEffects();
  await page.reload();
  await assertPersistedEffects();
});

test('terminal autocomplete opens HoloTerminal and shortcut map remains wired', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: '`' })));
  const terminalInput = page.getByRole('textbox', { name: 'Terminal command input' });
  await terminalInput.fill('hol');
  await terminalInput.press('Tab');
  await expect(terminalInput).toHaveValue('holo ');
  await terminalInput.press('Enter');
  await expect(page.getByText('HOLO.TERM // v2.0')).toBeVisible();

  await page.getByRole('button', { name: 'Close terminal' }).click();
  await expect(terminalInput).not.toBeVisible();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Global Shortcuts' })).toBeVisible({ timeout: 10_000 });
});

test('keyboard / focuses search input', async ({ page }) => {
  await page.goto('/');
  const search = page.getByPlaceholder('Search projects, tags, tech...');
  await expect(search).toBeVisible();
  await page.locator('main').click();
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
});

test('project cards show reachability badge', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('project-connectivity-badge').first()).toBeVisible();
  await expect(page.getByTestId('project-connectivity-badge').first()).toContainText(/LIVE|DEGRADED|UNKNOWN/);
});

type WebGpuStub = 'absent' | 'no-adapter' | 'adapter';

// Pin WebGPU so the assertions don't depend on the CI runner's GPU: no API at all,
// the API without an adapter (headless Chromium's usual state), or a working adapter.
async function stubWebGpu(page: Page, mode: WebGpuStub) {
  await page.addInitScript((stub) => {
    const gpu = stub === 'absent' ? undefined : { requestAdapter: async () => (stub === 'adapter' ? {} : null) };
    Object.defineProperty(Navigator.prototype, 'gpu', { get: () => gpu, configurable: true });
  }, mode);
}

for (const mode of ['absent', 'no-adapter'] as const) {
  test(`card warns "Requires WebGPU" when WebGPU is unavailable (${mode})`, async ({ page }) => {
    await stubWebGpu(page, mode);
    await page.goto('/?q=XM Player');
    await expect(page.locator('#project-card-17').getByTestId('project-requirements-badge')).toContainText('Requires WebGPU');
  });
}

test('no WebGPU warning when an adapter is available', async ({ page }) => {
  await stubWebGpu(page, 'adapter');
  await page.goto('/?q=XM Player');
  await expect(page.locator('#project-card-17')).toBeVisible();
  await expect(page.getByTestId('project-requirements-badge')).toHaveCount(0);
});

test('projects without unmet requirements show no warning', async ({ page }) => {
  await stubWebGpu(page, 'absent');
  await page.goto('/?q=Tetris');
  await expect(page.locator('#project-grid [id^="project-card-"]')).toHaveCount(1);
  await expect(page.getByTestId('project-requirements-badge')).toHaveCount(0);
});

test('quick view lists requirements and flags the unsupported one', async ({ page }) => {
  await stubWebGpu(page, 'no-adapter');
  await page.goto('/?q=XM Player');
  await page.getByRole('button', { name: 'View details for XM Player' }).click();
  const requirements = page.getByRole('dialog').getByTestId('project-requirements');
  await expect(requirements).toBeVisible({ timeout: 10_000 });
  await expect(requirements.getByRole('listitem').filter({ hasText: 'WebGPU' })).toContainText('not supported');
  await expect(requirements.getByRole('listitem').filter({ hasText: 'WebAssembly' })).toContainText('(supported)');
});

test('map view loads without crashing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Neural Map View' }).click();
  await expect(page.getByText('NEURAL_MAP_VIEW')).toBeVisible();
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
});

test('lite constellation uses the map without requesting WebGPU chunks', async ({ page, context }) => {
  const gpuRequests: string[] = [];
  context.on('request', (request) => {
    if (/SystemConstellationGpu-|vendor-webgpu-/.test(request.url())) gpuRequests.push(request.url());
  });
  await page.addInitScript(() => localStorage.setItem('curator_perf', 'lite'));
  await page.goto('/?view=constellation');
  await expect(page.getByRole('button', { name: '2D map' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('NEURAL_MAP_VIEW')).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker?.controller != null);
  expect(gpuRequests).toEqual([]);
});

test('failed WebGPU initialization falls back without a blank view', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('curator_perf', 'full');
    Object.defineProperty(navigator, 'gpu', {
      configurable: true,
      value: { requestAdapter: async () => ({ isFallbackAdapter: false }) },
    });
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof getContext>) {
      if (args[0] === 'webgl' || args[0] === 'webgl2') return null;
      return getContext.apply(this, args);
    } as typeof getContext;
  });
  await page.goto('/?view=constellation');
  await expect(page.getByRole('button', { name: '2D map' })).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
  await expect(page.getByText('NEURAL_MAP_VIEW')).toBeVisible();
  await expect(page.getByRole('button', { name: 'WebGPU', exact: true })).toBeDisabled();
});

test('transmissions panel displays dispatches and opens quick view on click', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('curator_perf', 'lite'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'TRANSMISSIONS' }).first()).toBeVisible();
  const dispatchButton = page.getByRole('button', { name: /Open dispatch for/i }).first();
  await expect(dispatchButton).toBeVisible();
  await dispatchButton.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByText('Patch Notes')).toBeVisible();
});



test('orbital ops panel and terminal pass table work from a preset station', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: '`' })));
  const terminalInput = page.getByRole('textbox', { name: 'Terminal command input' });
  await terminalInput.fill('passes');
  await terminalInput.press('Enter');
  await expect(page.getByText(/PASS TABLE · GREENWICH, UK/)).toBeVisible();

  await terminalInput.fill('orbital');
  await terminalInput.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Orbital Ops' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('table')).toBeVisible();
  await panel.getByLabel('Ground Station').selectOption('reykjavik');
  await expect(panel.getByText(/REYKJAVÍK, ICELAND/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).not.toBeVisible();
});

test('full mode drives the starfield and particle network with the WASM visual core', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.addInitScript(() => localStorage.setItem('curator_perf', 'full'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-perf', 'full');
  // Set by OffscreenWorkerBackend from the worker's report of the engine it actually runs.
  await expect(page.locator('canvas[data-visual-engine="wasm"]')).toHaveCount(2, { timeout: 10_000 });
  // The cursor effects have no C++ port and stay on the JS engines in the same worker.
  await expect(page.locator('canvas[data-visual-engine="js"]')).not.toHaveCount(0);
  expect(errors.filter((text) => text.includes('visuals worker'))).toEqual([]);
});

test('balanced mode keeps the JS engines and never fetches the WASM visual core', async ({ page }) => {
  const wasmRequests: string[] = [];
  // Context-level, so requests from the visuals worker are seen as well as the page's.
  page.context().on('request', (request) => {
    if (request.url().endsWith('.wasm')) wasmRequests.push(request.url());
  });
  await page.addInitScript(() => localStorage.setItem('curator_perf', 'balanced'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-perf', 'balanced');
  await expect(page.locator('canvas[data-visual-engine="js"]')).not.toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('canvas[data-visual-engine="wasm"]')).toHaveCount(0);
  expect(wasmRequests).toEqual([]);
});
