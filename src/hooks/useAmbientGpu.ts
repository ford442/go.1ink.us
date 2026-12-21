import { useEffect, useState } from 'react';
import { readVisualEngineCeiling } from '../lib/visuals/engineCeiling';

export interface AmbientEngineTiers {
  /** Request the WASM visual core for the layers it implements. */
  wasm: boolean;
  /** Request the WebGPU engines; true only once a hardware adapter was found. */
  gpu: boolean;
}

/**
 * Which engine tiers the ambient layers may request. Nothing above JS outside
 * Full mode. In Full mode the stored ceiling (`lib/visuals/engineCeiling.ts`)
 * decides: WASM by default, WebGPU only when opted in *and* the page's shared
 * adapter probe (`lib/gpu/sharedGpu.ts`, loaded on demand so the entry chunk
 * never carries it) finds a hardware adapter. Until the probe answers, layers
 * run on WASM; when it does, they swap engines in the worker without
 * re-transferring their canvases.
 */
export default function useAmbientGpu(fullMode: boolean): AmbientEngineTiers {
  // Read once: changing the ceiling is a debugging/bench action followed by a reload.
  const [ceiling] = useState(() => readVisualEngineCeiling());
  const [hasAdapter, setHasAdapter] = useState(false);
  const wantsGpu = fullMode && ceiling === 'webgpu';

  useEffect(() => {
    if (!wantsGpu) return;
    let active = true;
    void import('../lib/gpu/sharedGpu')
      .then(({ probeHardwareAdapter }) => probeHardwareAdapter())
      .then((ok) => {
        if (active) setHasAdapter(ok);
      }, () => {});
    return () => {
      active = false;
    };
  }, [wantsGpu]);

  return { wasm: fullMode && ceiling !== 'js', gpu: wantsGpu && hasAdapter };
}
