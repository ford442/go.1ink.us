import { DEFAULT_ACCENT_RGB } from '../constants';
import { LINK_DISTANCE, MOUSE_DISTANCE, Particle, particleCount } from '../engines/particleNetworkEngine';
import type { Canvas2D, Engine, EngineInitOptions } from '../engines/types';
import type { ThemeId } from '../../../types';
import { BUFFER_USAGE, GpuSurface, PREMULTIPLIED_BLEND, SHADER_STAGE, parseAccentRgb } from './gpuSurface';
import type { GpuContext } from './gpuSurface';
import {
  PARTICLE_COMPUTE_WGSL,
  PARTICLE_PARAMS_SIZE,
  PARTICLE_RENDER_WGSL,
  PARTICLE_STRIDE,
  PARTICLE_WORKGROUP_SIZE,
} from './shaders';

interface ParticlePipelines {
  computeLayout: GPUBindGroupLayout;
  renderLayout: GPUBindGroupLayout;
  simulate: GPUComputePipeline;
  links: GPURenderPipeline;
  pointerLinks: GPURenderPipeline;
  particles: GPURenderPipeline;
}

function buildPipelines(gpu: GpuContext): ParticlePipelines {
  const { device, format } = gpu;
  const computeLayout = device.createBindGroupLayout({
    label: 'particleNetwork.compute',
    entries: [
      { binding: 0, visibility: SHADER_STAGE.COMPUTE, buffer: { type: 'uniform' } },
      { binding: 1, visibility: SHADER_STAGE.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  // The vertex stage may only read storage buffers, hence a second layout over the same buffer.
  const renderLayout = device.createBindGroupLayout({
    label: 'particleNetwork.render',
    entries: [
      { binding: 0, visibility: SHADER_STAGE.VERTEX | SHADER_STAGE.FRAGMENT, buffer: { type: 'uniform' } },
      { binding: 1, visibility: SHADER_STAGE.VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  });
  const computeModule = device.createShaderModule({ label: 'particleNetwork.compute', code: PARTICLE_COMPUTE_WGSL });
  const renderModule = device.createShaderModule({ label: 'particleNetwork.render', code: PARTICLE_RENDER_WGSL });
  const renderPipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [renderLayout] });
  const render = (label: string, vertex: string, fragment: string): GPURenderPipeline => device.createRenderPipeline({
    label,
    layout: renderPipelineLayout,
    vertex: { module: renderModule, entryPoint: vertex },
    fragment: { module: renderModule, entryPoint: fragment, targets: [{ format, blend: PREMULTIPLIED_BLEND }] },
    primitive: { topology: 'triangle-list' },
  });
  return {
    computeLayout,
    renderLayout,
    simulate: device.createComputePipeline({
      label: 'particleNetwork.simulate',
      layout: device.createPipelineLayout({ bindGroupLayouts: [computeLayout] }),
      compute: { module: computeModule, entryPoint: 'simulate' },
    }),
    links: render('particleNetwork.links', 'vsLink', 'fsLine'),
    pointerLinks: render('particleNetwork.pointerLinks', 'vsPointer', 'fsLine'),
    particles: render('particleNetwork.particles', 'vsParticle', 'fsParticle'),
  };
}

/**
 * The particle network on the GPU: a compute pass moves and bounces the
 * particles (they never leave GPU memory between reseeds), then three
 * instanced draws render the proximity links, the pointer links and the
 * particles. Seeding, counts, distances and alphas are the JS engine's
 * (`particleNetworkEngine.ts`). One difference: the 2D engine interleaves
 * each particle with its links, this one draws every link under every
 * particle; at these alphas that's indistinguishable.
 */
export class ParticleNetworkGpuEngine implements Engine {
  private readonly pipelines: ParticlePipelines;
  private readonly surface: GpuSurface;
  private readonly params: GPUBuffer;
  private readonly paramsData = new ArrayBuffer(PARTICLE_PARAMS_SIZE);
  private readonly paramsF32 = new Float32Array(this.paramsData);
  private readonly paramsU32 = new Uint32Array(this.paramsData);
  private particleBuffer: GPUBuffer | null = null;
  private capacity = 0;
  private computeGroup: GPUBindGroup | null = null;
  private renderGroup: GPUBindGroup | null = null;
  private ctx: Canvas2D | null = null;
  private width = 0;
  private height = 0;
  private density = 1;
  private count = 0;
  private accent = parseAccentRgb(DEFAULT_ACCENT_RGB);
  private pointerX: number | null = null;
  private pointerY: number | null = null;

  /** Throws when the surface can't be created; the core turns that into "no WebGPU engine". */
  constructor(private readonly gpu: GpuContext) {
    this.pipelines = gpu.cached('particleNetwork', () => buildPipelines(gpu));
    this.surface = new GpuSurface(gpu);
    this.params = gpu.device.createBuffer({
      label: 'particleNetwork.params',
      size: PARTICLE_PARAMS_SIZE,
      usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
    });
  }

  init(ctx: Canvas2D, width: number, height: number, options: EngineInitOptions): void {
    this.ctx = ctx;
    this.accent = parseAccentRgb(options.accentRgb);
    this.density = options.density;
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.surface.resize(width, height);
    this.seed();
  }

  /** Particle count currently simulated; exposed for tests and the bench. */
  get particleCount(): number {
    return this.count;
  }

  private seed(): void {
    const isDense = this.density > 1;
    const count = particleCount(this.width, this.height, this.density);
    if (count > this.capacity) this.allocate(count);
    this.count = count;
    if (count === 0) return;

    const data = new Float32Array((count * PARTICLE_STRIDE) / 4);
    for (let i = 0; i < count; i++) {
      const p = new Particle(this.width, this.height, isDense);
      const o = (i * PARTICLE_STRIDE) / 4;
      data[o] = p.x;
      data[o + 1] = p.y;
      data[o + 2] = p.vx;
      data[o + 3] = p.vy;
      data[o + 4] = p.radius;
    }
    this.gpu.device.queue.writeBuffer(this.particleBuffer!, 0, data);
  }

  private allocate(count: number): void {
    this.particleBuffer?.destroy();
    this.capacity = count;
    const buffer = this.gpu.device.createBuffer({
      label: 'particleNetwork.particles',
      size: count * PARTICLE_STRIDE,
      usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_DST,
    });
    this.particleBuffer = buffer;
    const entries = [
      { binding: 0, resource: { buffer: this.params } },
      { binding: 1, resource: { buffer } },
    ];
    this.computeGroup = this.gpu.device.createBindGroup({ layout: this.pipelines.computeLayout, entries });
    this.renderGroup = this.gpu.device.createBindGroup({ layout: this.pipelines.renderLayout, entries });
  }

  setPointer(x: number | null, y: number | null): void {
    this.pointerX = x;
    this.pointerY = y;
  }

  setTheme(accentRgb: string, _theme: ThemeId): void {
    this.accent = parseAccentRgb(accentRgb);
  }

  setDensity(density: number): void {
    this.density = density;
    this.seed();
  }

  setHover(): void {
    // Particle network doesn't react to hover.
  }

  tick(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const { device } = this.gpu;
    const count = this.count;
    const hasPointer = this.pointerX !== null && this.pointerY !== null;

    const f32 = this.paramsF32;
    f32[0] = this.width;
    f32[1] = this.height;
    f32[2] = this.pointerX ?? 0;
    f32[3] = this.pointerY ?? 0;
    f32[4] = this.accent[0];
    f32[5] = this.accent[1];
    f32[6] = this.accent[2];
    f32[7] = hasPointer ? 1 : 0;
    this.paramsU32[8] = count;
    f32[9] = LINK_DISTANCE;
    f32[10] = MOUSE_DISTANCE;
    device.queue.writeBuffer(this.params, 0, this.paramsData);

    const encoder = device.createCommandEncoder({ label: 'particleNetwork.frame' });
    if (count > 0) {
      const compute = encoder.beginComputePass();
      compute.setPipeline(this.pipelines.simulate);
      compute.setBindGroup(0, this.computeGroup);
      compute.dispatchWorkgroups(Math.ceil(count / PARTICLE_WORKGROUP_SIZE));
      compute.end();
    }
    const pass = this.surface.beginPass(encoder);
    if (count > 0) {
      pass.setBindGroup(0, this.renderGroup);
      pass.setPipeline(this.pipelines.links);
      pass.draw(6, count * count);
      if (hasPointer) {
        pass.setPipeline(this.pipelines.pointerLinks);
        pass.draw(6, count);
      }
      pass.setPipeline(this.pipelines.particles);
      pass.draw(6, count);
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
    this.surface.present(ctx, this.width, this.height);
  }

  dispose(): void {
    this.particleBuffer?.destroy();
    this.particleBuffer = null;
    this.capacity = 0;
    this.count = 0;
    this.params.destroy();
    this.surface.dispose();
    this.ctx = null;
  }
}
