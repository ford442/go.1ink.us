import type { TransferableCanvas } from './engines/types';
import type { EffectKind, EngineImpl } from './types';
import type { ThemeId } from '../../types';

export interface LayerInitPayload {
  layerId: string;
  effect: EffectKind;
  canvas: TransferableCanvas;
  width: number;
  height: number;
  accentRgb: string;
  theme: ThemeId;
  density: number;
  /**
   * Engine to drive the layer with; defaults to `'js'`. The worker walks down
   * from the request: `'webgpu'` -> `'wasm'` -> `'js'`, skipping any tier that
   * can't load or doesn't implement the effect.
   */
  engine?: EngineImpl;
}

export type HostToWorkerMessage =
  | { type: 'init'; payload: LayerInitPayload }
  | { type: 'resize'; layerId: string; width: number; height: number }
  | { type: 'setTheme'; layerId: string; accentRgb: string; theme: ThemeId }
  | { type: 'setPointer'; layerId: string; x: number | null; y: number | null }
  | { type: 'setDensity'; layerId: string; density: number }
  | { type: 'setHover'; layerId: string; hovering: boolean }
  | { type: 'setRunning'; layerId: string; running: boolean }
  /** Re-select the engine for a live layer (e.g. Full mode toggled) without re-transferring its canvas. */
  | { type: 'setEngine'; layerId: string; engine: EngineImpl }
  | { type: 'dispose'; layerId: string };

/*
 * Frame statistics are read inside the worker, not over this protocol: the
 * worker entry exposes `self.__visualRuntime.takeStats()` for the browser
 * bench (scripts/bench-visual-gpu.mjs, via Playwright's worker.evaluate), so
 * none of it ships in the page's entry chunk.
 */

export interface LayerFrameStats {
  layerId: string;
  effect: EffectKind;
  engine: EngineImpl | null;
  /** Ticks counted for this layer since the last read. */
  ticks: number;
  /** Mean CPU time spent inside this layer's tick(), in ms (for WebGPU, encoding + submit + blit, not GPU execution). */
  meanTickMs: number;
}

export interface WorkerFrameStats {
  /** Frames of the shared worker loop since the last read. */
  frames: number;
  /** Mean / 95th-percentile interval between shared-loop frames, in ms. A GPU-bound or overloaded worker shows here. */
  meanFrameMs: number;
  p95FrameMs: number;
  layers: LayerFrameStats[];
}

export type WorkerToHostMessage =
  | { type: 'ready'; layerId: string }
  /** The engine now driving the layer, sent whenever it's chosen or swapped. */
  | { type: 'engine'; layerId: string; engine: EngineImpl }
  | { type: 'error'; layerId?: string; message: string };
