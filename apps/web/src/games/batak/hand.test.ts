import { expect, test } from 'vitest';
import { batak, legalCards } from '@masa/game-batak';
import { sorted, reason, fan } from './hand';

test('the fan groups black and red suits in turn, aces high', () => {
  const hand = [13, 12, 39, 50, 0, 26, 14, 25, 1];
  expect(sorted(hand)).toEqual([0, 12, 1, 13, 25, 14, 39, 50, 26]);
  expect(hand[0]).toBe(13);
  expect(sorted([0, 39, 26])).toEqual([0, 26, 39]);
  expect(sorted([0, 13, 26])).toEqual([13, 0, 26]);
});

test('every remaining card keeps a touch target in the fan', () => {
  for (const [w, h] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [844, 390],
    [1280, 800],
  ] as const) {
    for (let count = 13; count > 0; count--) {
      const f = fan(w, h, count);
      expect(Math.min(f.step, f.paper, f.pitch)).toBeGreaterThanOrEqual(44);
      expect(f.wide).toBeLessThanOrEqual(w);
      expect(f.height).toBeLessThan(h / 2);
    }
  }
});

test('the rejected card and a legal alternative identify each obligation', () => {
  const { table } = batak.create(
    { players: ['a', 'b', 'c', 'd'] },
    Array.from({ length: 52 }, (_, i) => i),
  );
  const why = (lead: number[], hand: number[]) => {
    const trick = lead.map((card, seat) => ({ card, seat }));
    const legal = legalCards(hand, trick, 'hearts', false);
    expect(legal).not.toContain(hand[0]);
    return reason({ ...table, trick }, hand[0]!, legal[0]!);
  };
  expect(why([], [13, 3])).toBe('batakUnbroken');
  expect(why([3], [13, 2])).toBe('batakFollow');
  expect(why([3], [2, 4])).toBe('batakRaise');
  expect(why([3], [26, 16])).toBe('batakRuff');
  expect(why([3, 16], [15, 17])).toBe('batakRaise');
});
