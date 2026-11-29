/** Focus an element and smooth-scroll it to the middle of the viewport. */
export function focusIntoView(el: HTMLElement | null | undefined) {
  el?.focus();
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
