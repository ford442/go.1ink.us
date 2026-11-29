import soundSystem from '../../lib/SoundSystem';
import { DISPLAY_MODES } from '../../lib/displayModes';
import { handleCardNavigation } from './cardNavigation';
import { closeTerminal, handleEscape } from './escapeStack';
import type { ShortcutBinding } from './types';

/** Single-character keys (any of `chars`), ignored while typing in a field. */
const notTyping = (chars: string): ShortcutBinding['match'] => (e, c) =>
  !c.isTextEntry && chars.includes(e.key);

/**
 * Global keydown bindings, scanned in order; the first whose `match` passes runs and ends the scan. (Konami runs before this table on
 * every key; Alt key-up is handled by the hook.) Keep in sync with
 * ShortcutCheatsheet.
 */
export const KEYMAP: ShortcutBinding[] = [
  {
    match: (e, c) => e.key === 'Alt' && !c.isDataMode,
    run: (_e, c) => {
      c.setIsDataMode(true);
      c.addActivityLog('PROTOCOL OVERRIDE: DATA_MODE_ACTIVE');
    },
  },
  {
    match: notTyping('lL'),
    run: (e, c) => {
      e.preventDefault();
      c.setDisplayMode((prev) => {
        const nextMode = DISPLAY_MODES[(DISPLAY_MODES.indexOf(prev) + 1) % DISPLAY_MODES.length]!;
        c.addActivityLog(`SYS.UI: LAYOUT_UPDATED_${nextMode.toUpperCase()}`);
        return nextMode;
      });
    },
  },
  {
    match: notTyping('fF'),
    run: (e, c) => {
      e.preventDefault();
      c.setIsCinematicMode(prev => {
        const nextMode = !prev;
        if (nextMode) {
          c.addActivityLog('PROTOCOL OVERRIDE: FOCUS_MODE_ACTIVE');
          soundSystem.playSuccess();
        } else {
          c.addActivityLog('SYS.UI: FOCUS_MODE_DEACTIVATED');
          soundSystem.playClick();
        }
        return nextMode;
      });
    },
  },
  {
    match: notTyping('/'),
    run: (e, c) => {
      e.preventDefault();
      soundSystem.playKeystroke();
      c.searchInputRef.current?.focus();
    },
  },
  {
    match: (e, c) => !c.isTextEntry && (e.metaKey || e.ctrlKey) && e.key === 'k',
    run: (e, c) => {
      e.preventDefault();
      c.setIsOmniOpen(prev => {
        if (!prev) soundSystem.playSuccess();
        return !prev;
      });
    },
  },
  {
    match: notTyping('?'),
    run: (e, c) => {
      e.preventDefault();
      c.setIsCheatsheetOpen(prev => {
        if (!prev) soundSystem.playSuccess();
        return !prev;
      });
    },
  },
  {
    match: (e) => e.key === '`' || e.key === '~',
    run: (e, c) => {
      e.preventDefault();
      if (c.isTerminalOpen) {
        soundSystem.playClick();
        closeTerminal(c);
      } else {
        c.setIsTerminalOpen(true);
        soundSystem.playSuccess();
      }
    },
  },
  { match: (e) => e.key === 'Escape', run: handleEscape },
  { match: (e) => e.key.startsWith('Arrow'), run: handleCardNavigation },
];
