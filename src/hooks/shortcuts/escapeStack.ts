import { withViewTransition } from '../../lib/viewTransition';
import { animateTerminalClose } from '../../lib/terminalClose';
import soundSystem from '../../lib/SoundSystem';
import type { ShortcutContext } from './types';

export interface EscapeLayer {
  /** Truthy while this layer is showing. */
  isOpen: (ctx: ShortcutContext) => unknown;
  close: (ctx: ShortcutContext) => void;
}

export function closeTerminal(ctx: ShortcutContext) {
  animateTerminalClose(ctx.setIsTerminalClosing, ctx.setIsTerminalOpen);
}

/**
 * What Escape closes, topmost first. The first open layer is closed and the
 * key is consumed. New overlays (station picker, lab views, …) add a row here.
 */
export const ESCAPE_LAYERS: EscapeLayer[] = [
  { isOpen: (c) => c.contextMenu, close: (c) => c.setContextMenu(null) },
  { isOpen: (c) => c.isOmniOpen, close: (c) => c.setIsOmniOpen(false) },
  { isOpen: (c) => c.isCheatsheetOpen, close: (c) => c.setIsCheatsheetOpen(false) },
  {
    isOpen: (c) => c.isCinematicMode,
    close: (c) => { c.setIsCinematicMode(false); soundSystem.playClick(); },
  },
  { isOpen: (c) => c.isTerminalOpen, close: closeTerminal },
  {
    isOpen: (c) => c.selectedProjectRef.current,
    close: (c) => {
      if (c.closeProjectModal) c.closeProjectModal();
      else withViewTransition(() => c.setSelectedProject(null));
    },
  },
];

/** Nothing open: clear/blur search, or reset every filter. */
function escapeFallback(ctx: ShortcutContext) {
  const input = ctx.searchInputRef.current;
  if (document.activeElement === input) {
    if (input?.value) {
      ctx.setSearchQuery('');
      ctx.setCurrentPage(1);
    } else {
      input?.blur();
    }
    return;
  }
  withViewTransition(() => {
    ctx.setActiveFilters([]);
    ctx.setSearchQuery('');
    ctx.setSortOption('Featured');
    ctx.setCurrentPage(1);
  });
}

export function handleEscape(_e: KeyboardEvent, ctx: ShortcutContext) {
  const layer = ESCAPE_LAYERS.find((l) => l.isOpen(ctx));
  if (layer) layer.close(ctx);
  else escapeFallback(ctx);
}
