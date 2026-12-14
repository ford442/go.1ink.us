import { useCallback, useEffect, useMemo, useState } from 'react';
import usePersistedState from './usePersistedState';
import usePrefersReducedMotion from './usePrefersReducedMotion';
import {
  PERF_STORAGE_KEY,
  isCardMotionEnabled,
  parsePerformanceMode,
  resolveEffectiveMode,
  resolvePerformanceFlags,
  rerollRandomFlags,
} from '../lib/performanceMode';
import type { PerformanceMode } from '../types';

export default function usePerformanceMode() {
  const [performanceMode, setPerformanceMode] = usePersistedState(
    PERF_STORAGE_KEY,
    'auto' as PerformanceMode,
    {
      fromStorage: parsePerformanceMode,
      toStorage: (value: PerformanceMode) => value,
    }
  );

  const prefersReducedMotion = usePrefersReducedMotion();

  const effectiveMode = useMemo(
    () => resolveEffectiveMode(performanceMode, prefersReducedMotion),
    [performanceMode, prefersReducedMotion]
  );

  // Bumped by rerollPerformance to force a re-read of the (freshly re-rolled)
  // session flags below, since effectiveMode itself doesn't change on reroll.
  const [rerollNonce, setRerollNonce] = useState(0);

  const flags = useMemo(
    () => resolvePerformanceFlags(performanceMode, effectiveMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [performanceMode, effectiveMode, rerollNonce]
  );

  const cardMotion = isCardMotionEnabled(flags, prefersReducedMotion);

  const rerollPerformance = useCallback(() => {
    rerollRandomFlags();
    setRerollNonce((n) => n + 1);
    setPerformanceMode('random');
  }, [setPerformanceMode]);

  useEffect(() => {
    document.documentElement.dataset.perf = effectiveMode;
    if (performanceMode === 'auto') {
      document.documentElement.dataset.perfPref = 'auto';
    } else {
      document.documentElement.dataset.perfPref = performanceMode;
    }
  }, [effectiveMode, performanceMode]);

  // Lets pure-CSS hover lifts (Tailwind `hover:-translate-y-*` in cardStyles)
  // stay still unless card motion is on. Absent/`off` is the calm default.
  useEffect(() => {
    document.documentElement.dataset.cardMotion = cardMotion ? 'on' : 'off';
  }, [cardMotion]);

  return {
    performanceMode,
    setPerformanceMode,
    effectiveMode,
    flags,
    prefersReducedMotion,
    rerollPerformance,
  };
}
