import { flushSync } from 'react-dom';

/** Run a state update inside a View Transition when supported, else directly. */
export function withViewTransition(update: () => void) {
  if (document.startViewTransition) {
    document.startViewTransition(() => flushSync(update));
  } else {
    update();
  }
}
