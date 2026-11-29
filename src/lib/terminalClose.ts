/** Duration of the terminal's close animation (matches the CSS). */
export const TERMINAL_CLOSE_MS = 300;

/** Play the terminal close animation, then unmount it. */
export function animateTerminalClose(
  setIsTerminalClosing: (value: boolean) => void,
  setIsTerminalOpen: (value: boolean) => void,
) {
  setIsTerminalClosing(true);
  setTimeout(() => {
    setIsTerminalOpen(false);
    setIsTerminalClosing(false);
  }, TERMINAL_CLOSE_MS);
}
