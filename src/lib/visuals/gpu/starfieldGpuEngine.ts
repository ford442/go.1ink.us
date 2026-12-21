import { SHOOTING_STARS, seedStars, shootingStarSegment } from '../engines/starfieldEngine';
import type { Canvas2D, Engine, EngineInitOptions } from '../engines/types';
import type { ThemeId } from '../../../types';
import { BUFFER_USAGE, GpuSurface, PREMULTIPLIED_BLEND, SHADER_STAGE } from './gpuSurface';
import type { GpuContext } from './gpuSurface';
import { STAR_PARAMS_SIZE, STAR_STRIDE, STARFIELD_WGSL } from './shaders';

interface StarfieldPipelines {
  layout: GPUBindGroupLayout;
  stars: GPURenderPipeline;
  streaks: GPURenderPipeline;
}

function buildPipelines(gpu: GpuContext): StarfieldPipelines {
  const { device, format } = gpu;
  const layout = device.createBindGroupLayout({
    label: 'starfield',
    entries: [
      { binding: 0, visibility: SHADER_STAGE.VERTEX, buffer: { type: 'uniform' } },
      { binding: 1, visibility: SHADER_STAGE.VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  });
  const module = device.createShaderModule({ label: 'starfield', code: STARFIELD_WGSL });
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const render = (label: string, vertex: string, fragment: string): GPURenderPipeline => device.createRenderPipeline({
    label,
    layout: pipelineLayout,
    vertex: { module, entryPoint: vertex },
    fragment: { module, entryPoint: fragment, targets: [{ format, blend: PREMULTIPLIED_BLEND }] },
    primitive: { topology: 'triangle-list' },
  });
  return { layout, stars: render('starfield.stars', 'vsStar', 'fsStar'), streaks: render('starfield.streaks', 'vsStreak', 'fsStreak') };
}

/**
 * The starfield on the GPU: one instanced draw for every star (the twinkle
 * is a function of time, evaluated per vertex, so there is no simulation to
 * run) and one for the two shooting-star streaks, whose positions come from
 * the same `shootingStarSegment` the 2D engine uses. Star phases count from
 * this engine's first tick rather than the page's clock; phases are random
 * either way.
 */
export class StarfieldGpuEngine implements Engine {
  private readonly pipelines: StarfieldPipelines;
  private readonly surface: GpuSurface;
  private readonly params: GPUBuffer;
  private readonly paramsData = new Float32Array(STAR_PARAMS_SIZE / 4);
  private starBuffer: GPUBuffer | null = null;
  private capacity = 0;
  private group: GPUBindGroup | null = null;
  private ctx: Canvas2D | null = null;
  private width = 0;
  private height = 0;
  private density = 1;
  private count = 0;
  private startTime: number | null = null;

  constructor(private readonly gpu: GpuContext) {
    this.pipelines = gpu.cached('starfield', () => buildPipelines(gpu));
    this.surface = new GpuSurface(gpu);
    this.params = gpu.device.createBuffer({
      label: 'starfield.params',
      size: STAR_PARAMS_SIZE,
      usage: BUFFER_USAGE.UNIFORM | BUFFER_USAGE.COPY_DST,
    });
  }

  init(ctx: Canvas2D, width: number, height: number, options: EngineInitOptions): void {
    this.ctx = ctx;
    this.density = options.density;
    this.resize(width, height);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.surface.resize(width, height);
    this.seed();
  }

  get starCount(): number {
    return this.count;
  }

  private seed(): void {
    const stars = seedStars(this.density);
    const count = stars.length;
    if (count > this.capacity) this.allocate(count);
    this.count = count;
    if (count === 0) return;

    const data = new Float32Array((count * STAR_STRIDE) / 4);
    stars.forEach((star, i) => {
      const o = (i * STAR_STRIDE) / 4;
      data[o] = star.x;
      data[o + 1] = star.y;
      data[o + 2] = star.size;
      data[o + 3] = star.duration;
      data[o + 4] = star.delay;
    });
    this.gpu.device.queue.writeBuffer(this.starBuffer!, 0, data);
  }

  private allocate(count: number): void {
    this.starBuffer?.destroy();
    this.capacity = count;
    const buffer = this.gpu.device.createBuffer({
      label: 'starfield.stars',
      size: count * STAR_STRIDE,
      usage: BUFFER_USAGE.STORAGE | BUFFER_USAGE.COPY_DST,
    });
    this.starBuffer = buffer;
    this.group = this.gpu.device.createBindGroup({
      layout: this.pipelines.layout,
      entries: [
        { binding: 0, resource: { buffer: this.params } },
        { binding: 1, resource: { buffer } },
      ],
    });
  }

  setPointer(_x: number | null, _y: number | null): void {
    // Starfield doesn't react to the pointer.
  }

  setTheme(_accentRgb: string, _theme: ThemeId): void {
    // Stars are always white.
  }

  setDensity(density: number): void {
    this.density = density;
    this.seed();
  }

  setHover(): void {
    // Starfield doesn't react to hover.
  }

  tick(time: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.startTime === null) this.startTime = time;
    const elapsed = time - this.startTime;
    const { device } = this.gpu;

    const p = this.paramsData;
    p[0] = this.width;
    p[1] = this.height;
    p[2] = elapsed;
    SHOOTING_STARS.forEach((star, i) => {
      const segment = shootingStarSegment(star, elapsed, this.width, this.height);
      const o = 4 + i * 4;
      p[o] = segment?.tailX ?? 0;
      p[o + 1] = segment?.tailY ?? 0;
      p[o + 2] = segment?.headX ?? 0;
      p[o + 3] = segment?.headY ?? 0;
      p[12 + i] = segment?.opacity ?? 0;
    });
    device.queue.writeBuffer(this.params, 0, p);

    const encoder = device.createCommandEncoder({ label: 'starfield.frame' });
    const pass = this.surface.beginPass(encoder);
    if (this.count > 0) {
      pass.setBindGroup(0, this.group);
      pass.setPipeline(this.pipelines.stars);
      pass.draw(6, this.count);
      pass.setPipeline(this.pipelines.streaks);
      pass.draw(6, SHOOTING_STARS.length);
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
    this.surface.present(ctx, this.width, this.height);
  }

  dispose(): void {
    this.starBuffer?.destroy();
    this.starBuffer = null;
    this.capacity = 0;
    this.count = 0;
    this.params.destroy();
    this.surface.dispose();
    this.ctx = null;
  }
}
