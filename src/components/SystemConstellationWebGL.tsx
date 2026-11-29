import { Suspense, useCallback, useMemo, useRef, lazy } from 'react';
import { useBrowserContext } from '../app/context/BrowserContext';
import { useOverlayModalContext } from '../app/context/OverlayModalContext';
import { useSettingsContext } from '../app/context/SettingsContext';
import { useEffectsContext } from '../app/context/EffectsContext';
import { canUseConstellation3d } from '../lib/webglSupport';
import type { EnhancedProject } from '../types';
import ConstellationCanvas from './constellation/ConstellationCanvas';
import FallbackBanner from './constellation/FallbackBanner';

// Scene pieces live in ./constellation/ (StarNode, CameraRig fly-to, links,
// scene, canvas, fallback banner); this file is just the WebGL orchestrator.
const SystemMapFallback = lazy(() => import('./SystemMap'));
// Orbital Ops overlay (pass table / look angles / footprint) is its own lazy
// chunk so the ground propagator only loads once the constellation view does.
const ConstellationOrbitalOverlay = lazy(() => import('./OrbitalOps/ConstellationOrbitalOverlay'));

export default function SystemConstellation({ onFailure }: { onFailure: () => void }) {
  const { filteredProjects } = useBrowserContext();
  const { handleProjectSelect } = useOverlayModalContext();
  const { theme, handleDisplayModeChange } = useSettingsContext();
  const { flags } = useEffectsContext();
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Derive the capability decision instead of syncing it into state from an
  // effect (which triggers an extra render / cascading update). The WebGL
  // probe is synchronous, so there is no async phase to wait on.
  const { use3d, fallbackReason } = useMemo(() => {
    const ok = canUseConstellation3d(flags.constellation3d);
    let reason = '';
    if (!ok) {
      reason = flags.constellation3d
        ? 'WebGL unavailable or software renderer detected'
        : 'Performance mode is set to Lite';
    }
    return { use3d: ok, fallbackReason: reason };
  }, [flags.constellation3d]);

  const handleSelect = useCallback((project: EnhancedProject) => {
    handleProjectSelect(project);
  }, [handleProjectSelect]);

  const openMap = useCallback(() => {
    handleDisplayModeChange('map');
  }, [handleDisplayModeChange]);

  if (!use3d) {
    return (
      <div className="relative min-h-[480px] rounded-xl border border-accent-500/20 overflow-hidden tinted-glass">
        <FallbackBanner reason={fallbackReason} onOpenMap={openMap} />
        <Suspense fallback={
          <div className="flex items-center justify-center min-h-[400px]">
            <span className="font-mono text-accent-400 text-xs tracking-widest uppercase animate-pulse">Loading neural map...</span>
          </div>
        }>
          <SystemMapFallback />
        </Suspense>
        <Suspense fallback={null}>
          <ConstellationOrbitalOverlay variant="table" />
        </Suspense>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full min-h-[480px] h-[min(72vh,720px)] rounded-xl border border-accent-500/30 overflow-hidden tinted-glass shadow-[0_0_30px_rgba(var(--rgb-accent-400),0.12)]"
    >
      <div className="absolute top-3 left-3 z-10 px-2 py-1 rounded-md bg-black/50 border border-accent-500/30 font-mono text-[10px] text-accent-400 uppercase tracking-[0.2em] pointer-events-none">
        Constellation · {filteredProjects.length} nodes
      </div>
      <p className="sr-only">
        Three-dimensional constellation view. Click a star to fly in and open the project briefing.
      </p>
      <ConstellationCanvas
        projects={filteredProjects}
        theme={theme}
        onSelectProject={handleSelect}
        onFailure={onFailure}
      />
      <Suspense fallback={null}>
        <ConstellationOrbitalOverlay variant="hud" />
      </Suspense>
      <div className="absolute bottom-3 right-3 z-10 font-mono text-[9px] text-gray-500 tracking-widest uppercase pointer-events-none">
        Drag to orbit · Scroll to zoom · Click to warp
      </div>
    </div>
  );
}
