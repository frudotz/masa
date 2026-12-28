/* Small helpers for people who play by keyboard. */

/** True while the last thing pressed was a key. */
let byKeyboard = false;
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (byKeyboard = true), true);
  window.addEventListener('pointerdown', () => (byKeyboard = false), true);
}

/**
 * Hands the focus to the next thing to press, after the pressed one has gone. Does nothing for
 * people who point, and never takes the focus out of a dialog.
 */
export function offerFocus(root: Element | undefined, selector: string): void {
  if (!byKeyboard || !root) return;
  const active = document.activeElement;
  if (active && active !== document.body && !root.contains(active)) return;
  root
    .querySelector<HTMLElement | SVGElement>(selector)
    ?.focus({ preventScroll: true });
}
