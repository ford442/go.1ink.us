import type { Canvas2D } from '../engines/types';

// Flag values from the WebGPU spec, spelled out so this module also loads
// under Node (tests, bench) where the GPUBufferUsage/GPUShaderStage globals don't exist.
export const BUFFER_USAGE = { COPY_DST: 0x8, VERTEX: 0x20, UNIFORM: 0x40, STORAGE: 0x80 } as const;
export const SHADER_STAGE = { VERTEX: 0x1, FRAGMENT: 0x2, COMPUTE: 0x4 } as const;

/** The parts of an `OffscreenCanvas` a GPU surface uses; injectable for tests. */
export interface GpuSurfaceCanvas {
  width: number;
  height: number;
  getContext(contextId: 'webgpu'): Pick<GPUCanvasContext, 'configure' | 'unconfigure' | 'getCurrentTexture'> | null;
  transferToImageBitmap(): ImageBitmap;
}

/** Everything one thread's ambient GPU engines share: the device, the canvas format and a pipeline cache. */
export interface GpuContext {
  readonly device: GPUDevice;
  readonly format: GPUTextureFormat;
  createCanvas(width: number, height: number): GpuSurfaceCanvas;
  /** Pipelines are compiled once per device and effect, however many layers use them. */
  cached<T>(key: string, build: () => T): T;
}

export function createGpuContext(
  device: GPUDevice,
  format: GPUTextureFormat,
  createCanvas: (width: number, height: number) => GpuSurfaceCanvas,
): GpuContext {
  const cache = new Map<string, unknown>();
  return {
    device,
    format,
    createCanvas,
    cached<T>(key: string, build: () => T): T {
      if (!cache.has(key)) cache.set(key, build());
      return cache.get(key) as T;
    },
  };
}

/**
 * A private WebGPU canvas for one layer, blitted onto the layer's own 2D
 * canvas once per frame.
 *
 * The layer canvas already has a 2D context (the worker picks the engine
 * after the canvas was transferred, and may swap it later), and a canvas
 * can't hold a 2D and a WebGPU context at once. Rendering here and copying
 * across keeps every engine swap (WebGPU <-> WASM <-> JS, device loss, Full
 * mode toggled) as cheap as it is between the CPU engines, at the cost of
 * one full-layer GPU copy per frame. That copy is part of what the bench has
 * to show is worth it.
 */
export class GpuSurface {
  private readonly canvas: GpuSurfaceCanvas;
  private readonly context: Pick<GPUCanvasContext, 'configure' | 'unconfigure' | 'getCurrentTexture'>;

  constructor(gpu: GpuContext) {
    this.canvas = gpu.createCanvas(1, 1);
    const context = this.canvas.getContext('webgpu');
    if (!context) throw new Error('WebGPU canvas context unavailable');
    context.configure({ device: gpu.device, format: gpu.format, alphaMode: 'premultiplied' });
    this.context = context;
  }

  resize(width: number, height: number): void {
    // A zero-sized texture is invalid; a 1px surface for a hidden layer is not.
    this.canvas.width = Math.max(1, Math.floor(width));
    this.canvas.height = Math.max(1, Math.floor(height));
  }

  /** Starts this frame's render pass, cleared to transparent. */
  beginPass(encoder: GPUCommandEncoder): GPURenderPassEncoder {
    return encoder.beginRenderPass({
      colorAttachments: [{
        view: this.context.getCurrentTexture().createView(),
        clearValue: { r: 0, g: 0, b: 0, a: 0 },
        loadOp: 'clear',
        storeOp: 'store',
      }],
    });
  }

  /** Copies the frame just submitted onto the layer's 2D canvas. */
  present(ctx: Canvas2D, width: number, height: number): void {
    const frame = this.canvas.transferToImageBitmap();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(frame, 0, 0);
    frame.close();
  }

  dispose(): void {
    this.context.unconfigure();
  }
}

/** Premultiplied source-over, matching Canvas2D's default compositing. */
export const PREMULTIPLIED_BLEND: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
};

/** Parses an `"r, g, b"` accent (the format `ambientSignals` produces) into 0..1 floats. */
export function parseAccentRgb(accentRgb: string): [number, number, number] {
  const parts = accentRgb.split(',').map((part) => Number.parseFloat(part));
  const channel = (value: number | undefined) => (value !== undefined && Number.isFinite(value) ? Math.min(255, Math.max(0, value)) / 255 : 1);
  return [channel(parts[0]), channel(parts[1]), channel(parts[2])];
}
