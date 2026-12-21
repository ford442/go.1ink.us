// A recording stand-in for a WebGPU device + OffscreenCanvas, so the WebGPU
// engines' CPU side (buffer layout, seeding, draw/dispatch counts, the blit)
// runs under Node, where there is no GPU. Shared by test-visual-gpu.mjs and
// bench-visual-core.mjs. It validates nothing a real device would: shader
// compilation and rendering are only exercised in a browser
// (scripts/bench-visual-gpu.mjs).
import { createGpuContext } from '../../src/lib/visuals/gpu/gpuSurface.ts';

export function createFakeGpu({ record = true } = {}) {
  const log = [];
  const push = record ? (entry) => log.push(entry) : () => {};
  const buffers = [];
  const listeners = new Map();
  let loseDevice;

  const pass = (kind) => ({
    setPipeline: (pipeline) => push([`${kind}.setPipeline`, pipeline.label]),
    setBindGroup: (index, group) => push([`${kind}.setBindGroup`, index, group?.layout?.label]),
    draw: (vertices, instances) => push([`${kind}.draw`, vertices, instances]),
    dispatchWorkgroups: (x) => push([`${kind}.dispatch`, x]),
    end: () => push([`${kind}.end`]),
  });

  const device = {
    log,
    buffers,
    lost: new Promise((resolve) => { loseDevice = resolve; }),
    addEventListener: (type, listener) => listeners.set(type, listener),
    createBindGroupLayout: (d) => ({ label: d.label, entries: d.entries }),
    createPipelineLayout: (d) => ({ layouts: d.bindGroupLayouts }),
    createShaderModule: (d) => { push(['createShaderModule', d.label]); return { label: d.label, code: d.code }; },
    createComputePipeline: (d) => { push(['createComputePipeline', d.label]); return { label: d.label }; },
    createRenderPipeline: (d) => { push(['createRenderPipeline', d.label]); return { label: d.label, descriptor: d }; },
    createBindGroup: (d) => ({ layout: d.layout, entries: d.entries }),
    createBuffer: (d) => {
      const buffer = { label: d.label, size: d.size, usage: d.usage, destroyed: false, data: new Uint8Array(d.size), destroy() { this.destroyed = true; } };
      buffers.push(buffer);
      return buffer;
    },
    createCommandEncoder: () => ({
      beginComputePass: () => pass('compute'),
      beginRenderPass: (d) => { push(['beginRenderPass', d.colorAttachments[0].loadOp]); return pass('render'); },
      finish: () => ({}),
    }),
    queue: {
      writeBuffer: (buffer, offset, data) => {
        const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
        buffer.data.set(bytes, offset);
      },
      submit: (commands) => push(['submit', commands.length]),
    },
    /** Test hook: simulate a device loss. */
    lose: (reason = 'unknown', message = 'test') => loseDevice({ reason, message }),
    /** Test hook: simulate an uncaptured validation error. */
    emitError: (message) => listeners.get('uncapturederror')?.({ error: { message } }),
  };

  const canvases = [];
  const createCanvas = (width, height) => {
    const canvas = {
      width,
      height,
      configured: null,
      getContext: (id) => (id === 'webgpu' ? {
        configure: (config) => { canvas.configured = config; },
        unconfigure: () => { canvas.configured = null; },
        getCurrentTexture: () => ({ createView: () => ({}) }),
      } : null),
      transferToImageBitmap: () => ({ width: canvas.width, height: canvas.height, closed: false, close() { this.closed = true; } }),
    };
    canvases.push(canvas);
    return canvas;
  };

  return { device, canvases, gpu: createGpuContext(device, 'bgra8unorm', createCanvas) };
}

/** A 2D context that only records the blit. */
export function createBlitCtx() {
  const calls = [];
  return {
    calls,
    clearRect: (...args) => calls.push(['clearRect', ...args]),
    drawImage: (image, x, y) => calls.push(['drawImage', image, x, y]),
  };
}
