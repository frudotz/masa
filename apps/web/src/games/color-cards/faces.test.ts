import { cards } from '@masa/game-color-cards';
import { translate } from '@masa/i18n';
import { describe, expect, it } from 'vitest';
import { cardName, layOut, sorted } from './faces';

describe('the own hand', () => {
  it('keeps number and shape of every card free, up to 40 cards on 320 px', () => {
    for (const [width, wish] of [
      [300, 86],
      [340, 97],
      [370, 105],
      [780, 180],
      [1100, 172],
    ] as const)
      for (let count = 1; count <= 40; count++) {
        const { card, height, at } = layOut(count, width, wish);
        const where = `${count} cards on ${width}`;
        expect(at, where).toHaveLength(count);
        for (const [i, { x, y }] of at.entries()) {
          expect(Math.abs(x) + card / 2, where).toBeLessThanOrEqual(
            width / 2 + 0.01,
          );
          const next = at[i + 1];
          // The corner print ends at 0.3 of the width.
          if (next && next.x > x)
            expect(next.x - x, where).toBeGreaterThan(0.24 * card);
          if (next && next.x <= x)
            expect(next.y - y, where).toBeGreaterThan(0.6 * card);
        }
        if (count <= 28) {
          const step = at.length > 1 ? at[1]!.x - at[0]!.x : card;
          expect(step, where).toBeGreaterThanOrEqual(0.33 * card - 0.01);
        }
        expect(height).toBeLessThan(3.5 * wish);
      }
  });

  it('sorts by colour and number without losing a card', () => {
    const all = cards.map(({ id }) => id);
    const order = sorted([...all].reverse());
    expect([...order].sort((a, b) => a - b)).toEqual(all);
    const colours = order.map((id) => cards[id]!.colour);
    expect(colours.filter((c, i) => c !== colours[i - 1])).toEqual([
      'red',
      'blue',
      'green',
      'yellow',
      null,
    ]);
  });

  it('names every card in both languages', () => {
    for (const locale of ['tr', 'en'] as const) {
      const spoken = cards.map(({ id }) =>
        cardName((key, params) => translate(locale, key, params), id),
      );
      expect(new Set(spoken).size).toBe(4 * 13 + 2);
      for (const name of spoken) expect(name).not.toMatch(/[{}]|undefined/);
    }
  });
});
