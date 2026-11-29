import type { RefObject } from 'react';
import type { UseGlobalShortcutsParams } from '../useGlobalShortcuts';

/** Everything a binding or Escape layer can read/act on for one keydown. */
export interface ShortcutContext extends UseGlobalShortcutsParams {
  searchInputRef: RefObject<HTMLInputElement | null>;
  /** Focus is inside an <input>/<textarea>. */
  isTextEntry: boolean;
}

export interface ShortcutBinding {
  /** Key combo plus any guard (e.g. not while typing); false = keep scanning. */
  match: (e: KeyboardEvent, ctx: ShortcutContext) => boolean;
  run: (e: KeyboardEvent, ctx: ShortcutContext) => void;
}
