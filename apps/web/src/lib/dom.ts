export async function copyToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.writeText !== 'function'
  ) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function focusElementById(id: string): void {
  if (typeof document === 'undefined') return;
  const el = document.getElementById(id);
  if (el instanceof HTMLElement) {
    el.focus();
  }
}

/** A moment as the hour on this device; midnight UTC if nobody said when. */
export function clockTime(at: number | null, locale: string): string {
  return at === null || at <= 0
    ? '00:00 UTC'
    : new Intl.DateTimeFormat(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(at);
}

/** Whether a page of another origin shows this one inside itself. */
export function isFramedByOthers(page: Window = window): boolean {
  if (page.top === page || !page.top) return false;
  try {
    return page.top.location.origin !== page.location.origin;
  } catch {
    // Only the address of a foreign page cannot be read.
    return true;
  }
}
