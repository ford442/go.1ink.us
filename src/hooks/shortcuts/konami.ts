import soundSystem from '../../lib/SoundSystem';
import type { ShortcutContext } from './types';

const KONAMI_CODE = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];

/** Returns a key feeder; it toggles God Mode when the full sequence lands. */
export function createKonamiTracker() {
  let index = 0;
  return (key: string, { setIsGodMode, addActivityLog }: ShortcutContext) => {
    if (key !== KONAMI_CODE[index]) {
      index = 0;
      return;
    }
    index++;
    if (index < KONAMI_CODE.length) return;
    index = 0;
    setIsGodMode(prev => {
      const nextState = !prev;
      if (nextState) {
        soundSystem.playEpicUnlock();
        addActivityLog('SYS_OVERRIDE: GOD_MODE_ACTIVATED');
      } else {
        soundSystem.playAlert();
        addActivityLog('SYS_OVERRIDE: GOD_MODE_DEACTIVATED');
      }
      return nextState;
    });
  };
}
