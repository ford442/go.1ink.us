import { isFallbackAdapter, requestSharedAdapter } from './gpu/sharedGpu';
import { probeWebGL } from './webglSupport';

export type GpuCapability = 'webgpu' | 'webgl' | 'software' | 'none';

export async function probeGpu(): Promise<GpuCapability> {
  // The shared adapter request never rejects; a denied adapter is null and we
  // continue to the WebGL probe.
  const adapter = await requestSharedAdapter();
  if (adapter && !isFallbackAdapter(adapter)) return 'webgpu';
  const gl = probeWebGL();
  return gl.supported ? (gl.isSoftware ? 'software' : 'webgl') : 'none';
}
