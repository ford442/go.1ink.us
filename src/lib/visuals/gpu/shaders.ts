// WGSL for the ambient WebGPU engines. Both draw in canvas pixels (origin top
// left, y down, the same space as the 2D engines) and output premultiplied
// alpha, blended with one / one-minus-src-alpha, which is Canvas2D's
// source-over in the same (non-linear) colour space.

/** Shared helpers: pixel -> clip space, and the six corners of an instanced quad. */
const COMMON = /* wgsl */ `
fn toClip(p: vec2f, viewport: vec2f) -> vec4f {
  return vec4f(p / viewport * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), 0.0, 1.0);
}

// Two triangles; x in [0, 1] runs along a segment, y in [-1, 1] across it.
fn segmentCorner(v: u32) -> vec2f {
  var corners = array<vec2f, 6>(
    vec2f(0.0, -1.0), vec2f(1.0, -1.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0),
  );
  return corners[v];
}

fn squareCorner(v: u32) -> vec2f {
  let c = segmentCorner(v);
  return vec2f(c.x * 2.0 - 1.0, c.y);
}

struct Line {
  @builtin(position) position: vec4f,
  // Signed distance from the centre line, in px.
  @location(0) across: f32,
  // 0 at the start of the segment, 1 at the end.
  @location(1) along: f32,
  @location(2) alpha: f32,
  @location(3) halfWidth: f32,
};

// A segment from a to b, widened by one pixel of feather each side so the
// fragment shader can anti-alias it (the 2D canvas's lines are anti-aliased too).
fn segment(a: vec2f, b: vec2f, width: f32, alpha: f32, v: u32, viewport: vec2f) -> Line {
  let corner = segmentCorner(v);
  let d = b - a;
  let normal = vec2f(-d.y, d.x) / max(length(d), 1e-4);
  let half = width * 0.5 + 1.0;
  var out: Line;
  out.position = toClip(mix(a, b, corner.x) + normal * corner.y * half, viewport);
  out.across = corner.y * half;
  out.along = corner.x;
  out.alpha = alpha;
  out.halfWidth = width * 0.5;
  return out;
}

// A zero-area triangle outside the clip volume: rasterizes nothing.
fn culled() -> Line {
  var out: Line;
  out.position = vec4f(2.0, 2.0, 2.0, 1.0);
  out.across = 0.0;
  out.along = 0.0;
  out.alpha = 0.0;
  out.halfWidth = 0.0;
  return out;
}

// Pixel coverage of a line of half-width h at distance d from its centre.
fn lineCoverage(d: f32, h: f32) -> f32 {
  return clamp(h + 0.5 - abs(d), 0.0, 1.0);
}

struct Dot {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) radius: f32,
  @location(2) alpha: f32,
};

fn makeDot(center: vec2f, radius: f32, alpha: f32, v: u32, viewport: vec2f) -> Dot {
  let extent = radius + 1.0;
  let local = squareCorner(v) * extent;
  var out: Dot;
  out.position = toClip(center + local, viewport);
  out.local = local;
  out.radius = radius;
  out.alpha = alpha;
  return out;
}

fn dotCoverage(local: vec2f, radius: f32) -> f32 {
  return clamp(radius + 0.5 - length(local), 0.0, 1.0);
}
`;

/** Byte size of one `Particle` (pos, vel, radius, pad) in the storage buffer. */
export const PARTICLE_STRIDE = 24;
/** Byte size of the particle network's `Params` uniform. */
export const PARTICLE_PARAMS_SIZE = 48;
export const PARTICLE_WORKGROUP_SIZE = 64;

const PARTICLE_TYPES = /* wgsl */ `
struct Particle {
  pos: vec2f,
  vel: vec2f,
  radius: f32,
  _pad: f32,
};

struct Params {
  viewport: vec2f,
  pointer: vec2f,
  // rgb in 0..1; w = 1 while the pointer is on screen.
  accent: vec4f,
  count: u32,
  linkDistance: f32,
  mouseDistance: f32,
  _pad: f32,
};
`;

/** Moves every particle one step and bounces it off the viewport edges, exactly like `Particle.update`. */
export const PARTICLE_COMPUTE_WGSL = /* wgsl */ `
${PARTICLE_TYPES}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;

@compute @workgroup_size(${PARTICLE_WORKGROUP_SIZE})
fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= params.count) { return; }
  var p = particles[i];
  p.pos += p.vel;
  if (p.pos.x < 0.0 || p.pos.x > params.viewport.x) { p.vel.x = -p.vel.x; }
  if (p.pos.y < 0.0 || p.pos.y > params.viewport.y) { p.vel.y = -p.vel.y; }
  particles[i] = p;
}
`;

/**
 * Links, pointer links and particles. A link instance exists for every
 * ordered pair (count² instances, the lower triangle culled in the vertex
 * shader): at the 220-particle God Mode cap that is ~48k tiny vertex
 * invocations, cheaper on any GPU than building a compacted link list.
 */
export const PARTICLE_RENDER_WGSL = /* wgsl */ `
${PARTICLE_TYPES}
${COMMON}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

@vertex
fn vsLink(@builtin(vertex_index) v: u32, @builtin(instance_index) k: u32) -> Line {
  let i = k / params.count;
  let j = k % params.count;
  if (j <= i) { return culled(); }
  let a = particles[i].pos;
  let b = particles[j].pos;
  let dist = distance(a, b);
  if (dist >= params.linkDistance) { return culled(); }
  return segment(a, b, 0.6, 0.28 * (1.0 - dist / params.linkDistance), v, params.viewport);
}

@vertex
fn vsPointer(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Line {
  if (params.accent.w < 0.5) { return culled(); }
  let a = particles[i].pos;
  let dist = distance(a, params.pointer);
  if (dist >= params.mouseDistance) { return culled(); }
  return segment(a, params.pointer, 1.1, 0.55 * (1.0 - dist / params.mouseDistance), v, params.viewport);
}

@fragment
fn fsLine(in: Line) -> @location(0) vec4f {
  let a = in.alpha * lineCoverage(in.across, in.halfWidth);
  return vec4f(params.accent.rgb * a, a);
}

@vertex
fn vsParticle(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Dot {
  let p = particles[i];
  return makeDot(p.pos, p.radius, 0.55, v, params.viewport);
}

@fragment
fn fsParticle(in: Dot) -> @location(0) vec4f {
  let a = in.alpha * dotCoverage(in.local, in.radius);
  return vec4f(params.accent.rgb * a, a);
}
`;

/** Byte size of one `Star` (pos, size, duration, delay, pad). */
export const STAR_STRIDE = 24;
/** Byte size of the starfield's `Params` uniform. */
export const STAR_PARAMS_SIZE = 64;

/**
 * Twinkling stars and the two shooting-star streaks. Nothing here needs a
 * compute pass: a star's brightness is a pure function of time, evaluated in
 * the vertex shader. The streak positions (two of them) come from the CPU.
 */
export const STARFIELD_WGSL = /* wgsl */ `
${COMMON}
struct Star {
  pos: vec2f,
  size: f32,
  duration: f32,
  delay: f32,
  _pad: f32,
};

struct Params {
  viewport: vec2f,
  // ms since the starfield appeared
  time: f32,
  _pad: f32,
  // (tailX, tailY, headX, headY) per streak
  streakA: vec4f,
  streakB: vec4f,
  // x, y: streak opacities (0 = hidden)
  opacity: vec4f,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> stars: array<Star>;

@vertex
fn vsStar(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Dot {
  let s = stars[i];
  let cycle = ((params.time + s.delay) % s.duration) / s.duration;
  // 0 -> 1 -> 0 across the cycle, like the 2D engine's twinkle.
  let wave = sin(cycle * 3.14159265);
  return makeDot(s.pos * params.viewport, (s.size * 0.5) * (0.8 + wave * 0.3), 0.3 + wave * 0.7, v, params.viewport);
}

@fragment
fn fsStar(in: Dot) -> @location(0) vec4f {
  let a = in.alpha * dotCoverage(in.local, in.radius);
  return vec4f(a, a, a, a);
}

@vertex
fn vsStreak(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Line {
  let streak = select(params.streakA, params.streakB, i == 1u);
  let opacity = select(params.opacity.x, params.opacity.y, i == 1u);
  if (opacity <= 0.0) { return culled(); }
  return segment(streak.xy, streak.zw, 2.0, opacity, v, params.viewport);
}

@fragment
fn fsStreak(in: Line) -> @location(0) vec4f {
  // The 2D engine's gradient: transparent at both ends, full opacity mid-way.
  let a = in.alpha * (1.0 - abs(in.along * 2.0 - 1.0)) * lineCoverage(in.across, in.halfWidth);
  return vec4f(a, a, a, a);
}
`;
