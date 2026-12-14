import { useEffect, useMemo, useRef, useState } from 'react';
import AudioVisualizer from '../AudioVisualizer';
import Clock from '../Clock';
import { formatNetTelemetry } from '../../lib/projectConnectivity';
import { useSettingsContext } from '../../app/context/SettingsContext';
import { useCatalogCounts } from '../../app/context/CatalogCountsContext';
import { useOverlayChromeContext } from '../../app/context/OverlayChromeContext';
import { useEffectsContext } from '../../app/context/EffectsContext';
import useVoiceCommand from '../../hooks/useVoiceCommand';
import useOnlineStatus from '../../hooks/useOnlineStatus';
import { CommandHeaderStatusChips, CommandHeaderTelemetry } from './CommandHeaderStatus';
import CommandHeaderControls from './CommandHeaderControls';

export default function CommandHeader() {
  const { isSoundEnabled, setIsSoundEnabled, isCrtEnabled, setIsCrtEnabled, theme, changeTheme, isGodMode } = useSettingsContext();
  const { totalProjects } = useCatalogCounts();
  const { isCheatsheetOpen, setIsCheatsheetOpen } = useOverlayChromeContext();
  const { performanceMode, setPerformanceMode, effectiveMode } = useEffectsContext();
  const { isSupported, isListening, startListening, stopListening } = useVoiceCommand();
  const isOnline = useOnlineStatus();

  const netTelemetry = useMemo(() => formatNetTelemetry(), []);

  const [systemStats, setSystemStats] = useState(() => ({
    uptime: 0,
    liveNodes: netTelemetry.live,
    totalNodes: netTelemetry.total,
    catalogPct: netTelemetry.pct,
  }));

  useEffect(() => {
    const start = Date.now();
    const slowTimer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      setSystemStats((prev) => ({
        ...prev,
        uptime: elapsed,
      }));
    }, 1000);

    return () => clearInterval(slowTimer);
  }, []);

  const netLabel = `${systemStats.liveNodes}/${systemStats.totalNodes}`;

  // The bar wraps at narrow widths / high zoom, so publish its real height for
  // the page's top padding instead of assuming one row.
  const headerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => {
      root.style.setProperty('--command-header-h', `${el.offsetHeight}px`);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.style.removeProperty('--command-header-h');
    };
  }, []);

  return (
    <>
  <div ref={headerRef} className="fixed top-0 left-0 right-0 z-50 tinted-glass backdrop-blur-xl border-b border-accent-500/30 text-xs font-mono shadow-[0_0_15px_rgba(var(--rgb-accent-400),0.15)] drop-shadow">
    {!isOnline && (
      <div
        className="bg-amber-950/95 border-b border-amber-500/40 px-4 py-1 text-center text-[10px] font-mono tracking-widest text-amber-200"
        role="status"
        aria-live="polite"
      >
        OFFLINE PROTOCOL — browsing cached catalog. External project nodes unavailable until reconnect.
      </div>
    )}
    <div className="py-1.5 px-4 flex flex-wrap justify-between items-center gap-x-4 gap-y-1">
    <CommandHeaderStatusChips
      isOnline={isOnline}
      systemStats={systemStats}
      isGodMode={isGodMode}
      totalProjects={totalProjects}
      netLabel={netLabel}
    />

    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <CommandHeaderControls
        isSupported={isSupported}
        isListening={isListening}
        startListening={startListening}
        stopListening={stopListening}
        isSoundEnabled={isSoundEnabled}
        setIsSoundEnabled={setIsSoundEnabled}
        isCrtEnabled={isCrtEnabled}
        setIsCrtEnabled={setIsCrtEnabled}
        theme={theme}
        changeTheme={changeTheme}
        performanceMode={performanceMode}
        setPerformanceMode={setPerformanceMode}
        effectiveMode={effectiveMode}
        isCheatsheetOpen={isCheatsheetOpen}
        setIsCheatsheetOpen={setIsCheatsheetOpen}
      />

      <CommandHeaderTelemetry systemStats={systemStats} netLabel={netLabel} totalProjects={totalProjects} />

      <div className="hidden md:flex">
         <AudioVisualizer theme={theme} />
      </div>
      <Clock precision="milliseconds" />
    </div>
    </div>
  </div>
    </>
  );
}
