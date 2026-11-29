import { focusIntoView } from '../../lib/focusIntoView';
import type { ShortcutContext } from './types';

/** Spatial arrow-key movement between `.card-link`s; top row ↑ returns to search. */
export function handleCardNavigation(e: KeyboardEvent, { searchInputRef }: ShortcutContext) {
  // Prevent double-handling if focus originated from search input
  if (e.target === searchInputRef.current) return;

  const cardLinks = Array.from(document.querySelectorAll<HTMLElement>('.card-link'));
  const activeIndex = document.activeElement instanceof HTMLElement
    ? cardLinks.indexOf(document.activeElement)
    : -1;
  if (activeIndex === -1) return;

  e.preventDefault(); // Prevent page scroll
  // Columns of the current grid: lg:grid-cols-3 / md:grid-cols-2 / grid-cols-1
  const cols = window.matchMedia('(min-width: 1024px)').matches ? 3
    : window.matchMedia('(min-width: 768px)').matches ? 2 : 1;
  let nextIndex = activeIndex;

  if (e.key === 'ArrowRight') nextIndex = activeIndex + 1;
  if (e.key === 'ArrowLeft') nextIndex = activeIndex - 1;
  if (e.key === 'ArrowDown') nextIndex = activeIndex + cols;
  if (e.key === 'ArrowUp') {
    if (activeIndex < cols) {
      focusIntoView(searchInputRef.current);
      return;
    }
    nextIndex = activeIndex - cols;
  }

  if (nextIndex >= 0) focusIntoView(cardLinks[nextIndex]);
}
