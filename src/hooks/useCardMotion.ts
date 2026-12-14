import { useEffectsContext } from '../app/context/EffectsContext';
import { isCardMotionEnabled } from '../lib/performanceMode';

/**
 * True only when the user has explicitly opted into card motion (Full, or a
 * Random roll that includes it) and `prefers-reduced-motion` is not set.
 * Gates every moving card effect: idle float, hover lift, sibling blur/dim and
 * the title scramble. Off by default.
 */
export default function useCardMotion(): boolean {
  const { flags, prefersReducedMotion } = useEffectsContext();
  return isCardMotionEnabled(flags, prefersReducedMotion);
}
