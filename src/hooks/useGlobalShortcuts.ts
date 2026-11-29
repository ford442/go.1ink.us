import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { ContextMenuState } from './useContextMenu';
import type { DisplayMode, Project, SortOption } from '../types';
import { KEYMAP } from './shortcuts/keymap';
import { createKonamiTracker } from './shortcuts/konami';
import type { ShortcutContext } from './shortcuts/types';

export interface UseGlobalShortcutsParams {
  addActivityLog: (text: string) => void;
  contextMenu: ContextMenuState | null;
  isCinematicMode: boolean;
  setIsCinematicMode: Dispatch<SetStateAction<boolean>>;
  isDataMode: boolean;
  isOmniOpen: boolean;
  isTerminalOpen: boolean;
  setIsGodMode: Dispatch<SetStateAction<boolean>>;
  isCheatsheetOpen: boolean;
  setIsCheatsheetOpen: Dispatch<SetStateAction<boolean>>;
  selectedProjectRef: RefObject<Project | null>;
  setActiveFilters: Dispatch<SetStateAction<string[]>>;
  setContextMenu: Dispatch<SetStateAction<ContextMenuState | null>>;
  setCurrentPage: Dispatch<SetStateAction<number>>;
  setDisplayMode: Dispatch<SetStateAction<DisplayMode>>;
  setIsDataMode: Dispatch<SetStateAction<boolean>>;
  setIsOmniOpen: Dispatch<SetStateAction<boolean>>;
  setIsTerminalClosing: Dispatch<SetStateAction<boolean>>;
  setIsTerminalOpen: Dispatch<SetStateAction<boolean>>;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSelectedProject: Dispatch<SetStateAction<Project | null>>;
  closeProjectModal?: () => void;
  setSortOption: Dispatch<SetStateAction<SortOption>>;
}

/**
 * Window-level keyboard handling. The bindings themselves are data in
 * ./shortcuts/keymap.ts; the Escape stack is ./shortcuts/escapeStack.ts.
 */
export default function useGlobalShortcuts(params: UseGlobalShortcutsParams) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const paramsRef = useRef(params);

  useEffect(() => {
    paramsRef.current = params;
  });

  useEffect(() => {
    const feedKonami = createKonamiTracker();

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      const ctx: ShortcutContext = {
        ...paramsRef.current,
        searchInputRef,
        isTextEntry: activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement,
      };
      feedKonami(e.key, ctx);
      const binding = KEYMAP.find((b) => b.match(e, ctx));
      binding?.run(e, ctx);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') paramsRef.current.setIsDataMode(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  return { searchInputRef };
}
