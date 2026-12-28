import { describe, expect, test, vi } from 'vitest';
import {
  THEMES,
  STATUS_TONE_MAP,
  createToastController,
  focusOutlineOffset,
  getNextFocusTarget,
  isTheme,
} from './index';

describe('@masa/ui', () => {
  test('focus outline offset is positive and theme guards work', () => {
    expect(focusOutlineOffset).toMatch(/^\d+(?:\.\d+)?rem$/);
    expect(Number.parseFloat(focusOutlineOffset)).toBeGreaterThan(0);
    expect(THEMES).toEqual(['dark', 'light']);
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('light')).toBe(true);
    expect(isTheme('neon')).toBe(false);
    expect(STATUS_TONE_MAP['quota-exhausted']).toBe('danger');
    expect(STATUS_TONE_MAP.direct).toBe('ok');
  });

  test('toast controller caps visible items, notifies subscribers, and auto-dismisses', () => {
    vi.useFakeTimers();
    try {
      const controller = createToastController();
      const observed: number[] = [];
      const unsubscribe = controller.subscribe((items) => {
        observed.push(items.length);
      });

      const id1 = controller.push('One', 'info', 1000);
      controller.push('Two', 'ok', 0);
      controller.push('Three', 'warn', 0);
      controller.push('Four', 'danger', 0);
      controller.push('Five', 'info', 0);

      // Capped at 4 items
      expect(controller.getItems().map((t) => t.message)).toEqual([
        'Two',
        'Three',
        'Four',
        'Five',
      ]);

      controller.dismiss(id1);
      controller.clear();
      expect(controller.getItems()).toEqual([]);

      const autoId = controller.push('Auto', 'ok', 500);
      expect(controller.getItems().map((t) => t.id)).toEqual([autoId]);
      vi.advanceTimersByTime(500);
      expect(controller.getItems()).toEqual([]);

      unsubscribe();
      expect(observed.length).toBeGreaterThan(3);
    } finally {
      vi.useRealTimers();
    }
  });

  test('focus trap wraps from last to first and first to last', () => {
    const fakeEls = [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
    ] as unknown as HTMLElement[];
    expect(getNextFocusTarget(fakeEls, fakeEls[2]!, false)).toBe(fakeEls[0]);
    expect(getNextFocusTarget(fakeEls, fakeEls[0]!, true)).toBe(fakeEls[2]);
    expect(getNextFocusTarget(fakeEls, fakeEls[1]!, false)).toBeNull();
    expect(getNextFocusTarget(fakeEls, null, false)).toBe(fakeEls[0]);
    expect(getNextFocusTarget(fakeEls, null, true)).toBe(fakeEls[2]);
    expect(getNextFocusTarget([], null, false)).toBeNull();
  });
});
