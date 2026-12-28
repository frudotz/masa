const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export type DomElement = HTMLElement;
export type DomDivElement = HTMLDivElement;
export type DomMouseEvent = MouseEvent;
export type DomKeyboardEvent = KeyboardEvent;

export function getActiveHtmlElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  return document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
}

export function scheduleFocus(element: HTMLElement | null): void {
  if (!element || !element.isConnected) return;
  queueMicrotask(() => {
    if (element.isConnected) {
      element.focus();
    }
  });
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates =
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  return [...candidates].filter((el) => {
    if (
      el.hasAttribute('disabled') ||
      el.getAttribute('aria-hidden') === 'true'
    ) {
      return false;
    }
    return true;
  });
}

export function getNextFocusTarget(
  elements: readonly HTMLElement[],
  active: Element | null,
  shiftKey: boolean,
): HTMLElement | null {
  if (elements.length === 0) return null;
  const first = elements[0] ?? null;
  const last = elements[elements.length - 1] ?? null;
  if (!first || !last) return null;

  const currentIndex = active ? elements.indexOf(active as HTMLElement) : -1;
  if (currentIndex === -1) {
    return shiftKey ? last : first;
  }
  if (shiftKey && currentIndex === 0) {
    return last;
  }
  if (!shiftKey && currentIndex === elements.length - 1) {
    return first;
  }
  return null;
}
