import { VisualWorkerRuntime } from './visualWorkerRuntime';
import type { HostToWorkerMessage, WorkerToHostMessage } from '../protocol';

// Locally shadows the ambient DOM `self` (this file is a module, so the
// declaration is scoped here) with just the worker-global members this file
// needs, rather than pulling in the `webworker` lib — which conflicts with
// the `dom` lib this project's single tsconfig already uses everywhere else.
declare const self: {
  onmessage: ((event: MessageEvent<HostToWorkerMessage>) => void) | null;
  postMessage(message: WorkerToHostMessage): void;
  __visualRuntime?: VisualWorkerRuntime;
};

const runtime = new VisualWorkerRuntime(
  (message) => self.postMessage(message),
  undefined, // default engine factory (the JS engines)
  undefined, // default frame scheduler
  undefined,
  // Only invoked for a layer that requests 'wasm' (Full mode; see
  // createVisualBackend). The adapter chunk and the .wasm are both fetched on
  // that first request, never in a JS-only session.
  () => import('../wasm/loadVisualCore').then(({ loadVisualCore }) => loadVisualCore()),
  // Only invoked for a layer that requests 'webgpu' (Full mode, opted in, and
  // a hardware adapter on the page; see useAmbientGpu). The shaders and
  // engines are their own chunk; the worker requests its own device, since a
  // GPUDevice can't be posted from the page.
  () => import('../gpu/loadGpuCore').then(({ loadGpuCore }) => loadGpuCore()),
);

self.onmessage = (event) => runtime.handleMessage(event.data);
// For scripts/bench-visual-gpu.mjs, which reads frame stats with Playwright's
// worker.evaluate. Worker-side, so it costs the page's entry chunk nothing.
self.__visualRuntime = runtime;
