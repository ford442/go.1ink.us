/**
 * Main-thread WebGPU adapter and device, shared by everything on this thread
 * that needs one: the constellation globe's renderer, the constellation's
 * capability probe and the ambient-visuals opt-in probe (`useAmbientGpu`).
 * The adapter is requested once per page and the device at most once per
 * adapter, so switching the globe away and back reuses the same device.
 *
 * A `GPUDevice` can't be posted to a worker, so the ambient layers, which
 * run in the visuals worker, hold that thread's own device
 * (`lib/visuals/gpu/loadGpuCore.ts`, one for every ambient layer). One device
 * per thread is the lower bound; this module and the worker core keep it there.
 */

interface GpuHost {
  navigator?: { gpu?: Pick<GPU, 'requestAdapter'> | null };
}

/** Legacy adapters carried `isFallbackAdapter` on the adapter itself; current ones carry it on `info`. */
type AdapterLike = Pick<GPUAdapter, 'requestDevice' | 'features'> & {
  info?: Partial<GPUAdapterInfo>;
  isFallbackAdapter?: boolean;
};

let adapterPromise: Promise<AdapterLike | null> | null = null;
let devicePromise: Promise<GPUDevice | null> | null = null;

/** True for a software (fallback) adapter, which the app treats as "no WebGPU" for its own rendering. */
export function isFallbackAdapter(adapter: { info?: Partial<GPUAdapterInfo>; isFallbackAdapter?: boolean }): boolean {
  return Boolean(adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter);
}

/** The page's adapter, requested once. Never rejects; a denied or missing adapter is `null` (and is retried on the next call). */
export function requestSharedAdapter(): Promise<AdapterLike | null> {
  if (adapterPromise) return adapterPromise;
  const gpu = (globalThis as GpuHost).navigator?.gpu;
  if (typeof gpu?.requestAdapter !== 'function') return Promise.resolve(null);
  const pending = (async () => {
    try {
      return ((await gpu.requestAdapter()) as AdapterLike | null) ?? null;
    } catch {
      return null;
    }
  })();
  adapterPromise = pending;
  void pending.then((adapter) => {
    if (!adapter && adapterPromise === pending) adapterPromise = null;
  });
  return pending;
}

/** Whether this page has a hardware (non-fallback) WebGPU adapter. */
export async function probeHardwareAdapter(): Promise<boolean> {
  const adapter = await requestSharedAdapter();
  return adapter !== null && !isFallbackAdapter(adapter);
}

/**
 * The thread's shared device, on a hardware adapter only. It enables every
 * feature the adapter offers, as three's WebGPU backend does for a device it
 * creates itself, so handing it to `WebGPURenderer({ device })` changes
 * nothing for the renderer. Consumers must not `destroy()` it. After a loss
 * the next call requests a fresh adapter and device.
 */
export function acquireSharedGpuDevice(): Promise<GPUDevice | null> {
  if (devicePromise) return devicePromise;
  const pending = (async () => {
    const adapter = await requestSharedAdapter();
    if (!adapter || isFallbackAdapter(adapter)) return null;
    try {
      const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features] as GPUFeatureName[] });
      void device.lost.then(() => {
        if (devicePromise !== pending) return;
        devicePromise = null;
        // An adapter hands out one device; a replacement needs a new adapter.
        adapterPromise = null;
      });
      return device;
    } catch {
      return null;
    }
  })();
  devicePromise = pending;
  void pending.then((device) => {
    if (!device && devicePromise === pending) {
      devicePromise = null;
      adapterPromise = null;
    }
  });
  return pending;
}

/** Test-only: forget the memoized adapter and device. */
export function resetSharedGpuForTest(): void {
  adapterPromise = null;
  devicePromise = null;
}
