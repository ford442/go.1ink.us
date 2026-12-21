import { OffscreenWorkerBackend } from './OffscreenWorkerBackend';
import type { VisualWorkerClient } from '../VisualWorkerClient';
import type { EffectKind } from '../types';

/**
 * Worker-backed layer driven by the WGSL engines (`lib/visuals/gpu/`) on the
 * worker's own WebGPU device. Same transfer and `postMessage` proxying as
 * `OffscreenWorkerBackend`; only the requested engine differs. The worker
 * requests the device on the first such layer, shares it with every other
 * GPU layer, and walks down to WASM, then JS, if it can't get one, if the
 * device is lost later, or for an effect the GPU engines don't implement.
 */
export class WebGpuWorkerBackend extends OffscreenWorkerBackend {
  constructor(kind: EffectKind, client?: VisualWorkerClient) {
    super(kind, client, 'webgpu');
  }
}
