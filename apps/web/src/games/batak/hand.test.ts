import { expect, test } from 'vitest';
import { batak, legalCards } from '@masa/game-batak';
import { columns, fan, goalOf, openLayout, reason, sorted } from './hand';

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

test('an open hand stays readable and beside the middle at every size', () => {
  const usual = [0, 1, 2, 3, 13, 14, 15, 26, 27, 28, 39, 40, 41];
  const long = [0, 1, 2, 3, 4, 5, 6, 13, 14, 15, 26, 27, 39];
  for (const [w, h] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [844, 390],
    [1280, 800],
  ] as const)
    for (const far of [true, false]) {
      const { size, columns } = openLayout(w, h, far, usual);
      expect(size, `${w}x${h}`).toBeGreaterThanOrEqual(13);
      expect(columns * 4 * size).toBeLessThan(w / 2);
      expect((4 / columns) * 1.3 * size).toBeLessThan(h / 4);
      expect(openLayout(w, h, far, long).size).toBeGreaterThanOrEqual(10);
      expect(openLayout(w, h, far, []).size).toBeGreaterThanOrEqual(13);
    }
});

test('the sheet has a column for each side in pairs, the own side first', () => {
  const setup = { players: ['a', 'b', 'c', 'd'] };
  const deck = Array.from({ length: 52 }, (_, i) => i);
  const names = ['Ada', 'Derya', 'Nazlı', 'Ece'];
  const us = ['Biz', 'Onlar'] as const;
  const alone = batak.create(setup, deck).table;
  expect(columns(alone, names, 1, us).map(({ name }) => name)).toEqual(names);
  const pairs = {
    ...batak.create({ ...setup, options: { form: 'pairs', hands: 5 } }, deck)
      .table,
    bidder: 3,
    bid: 9,
  };
  expect(columns(pairs, names, 1, us)).toEqual([
    { seat: 1, name: 'Biz' },
    { seat: 0, name: 'Onlar' },
  ]);
  expect(columns(pairs, names, null, us)[0]!.name).toBe('Ada, Nazlı');
  expect([0, 1, 2, 3].map((seat) => goalOf(pairs, seat))).toEqual([
    '–',
    9,
    '–',
    9,
  ]);
  expect(goalOf({ ...alone, bidder: 3, bid: 9 }, 1)).toBe('–');
});
