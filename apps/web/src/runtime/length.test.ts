import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { Deal, deal } from './dealer.test-helper';
import { readSettings, terms } from './rules';

/* The length of a match is chosen at the table and signed in START. */
const okeyEnd = ({ scores }: { scores: readonly number[] }) =>
  scores.some((score) => score <= 0);

test.each([20, 10])(
  'Okey from %i points',
  async (points) => {
    const game = await deal('okey', 4, 0, { points, colour: 'no' });
    expect(game.table.scores).toEqual(Array(4).fill(points));
    while (!game.table.end) {
      expect(okeyEnd(game.table) && game.table.phase === 'over').toBe(false);
      await game.step();
    }
    expect(okeyEnd(game.table)).toBe(true);
  },
  60000,
);

test.each([9, 5, 3])(
  '101 over %i hands',
  async (hands) => {
    const game = await deal('okey-101', 4, 0, {
      form: 'solo',
      hands,
      rising: 'no',
    });
    while (!game.table.end) await game.step();
    expect(game.table.hand).toBe(hands);
  },
  60000,
);

test.each([101, 151])(
  'Pişti to %i',
  async (target) => {
    const game = await deal('pisti', 4, 0, { target });
    while (!game.table.end) {
      if (game.table.phase === 'over')
        expect(Math.max(...game.table.scores)).toBeLessThan(target);
      await game.step();
    }
    expect(Math.max(...game.table.scores)).toBeGreaterThanOrEqual(target);
  },
  60000,
);

test.each([
  ['okey', { points: 20, colour: 'no' }, { points: 10, colour: 'no' }],
  [
    'okey-101',
    { form: 'solo', hands: 9, rising: 'no' },
    { form: 'solo', hands: 3, rising: 'no' },
  ],
  ['okey', { points: 20, colour: 'yes' }, { points: 20, colour: 'no' }],
  [
    'okey-101',
    { form: 'solo', hands: 9, rising: 'yes' },
    { form: 'solo', hands: 9, rising: 'no' },
  ],
  ['pisti', { target: 101 }, { target: 151 }],
] as const)(
  '%s: a guest refuses a first table of with different rules from those signed',
  async (kind, signed, dealt) => {
    const agreed = new Deal(kind, 2, 0, signed);
    const other = new Deal(kind, 2, 0, dealt);
    const [entry, forged] = [await agreed.entry(), await other.entry()];
    expect(entry!.answers).toEqual([true]);
    const [, guest] = agreed.ports;
    expect(
      await guest!.check(
        agreed.at,
        forged!.body,
        null,
        forged!.detail(1) as never,
      ),
    ).toBe(false);
  },
);

test.each([
  ['color-cards', { stack: true }],
  ['color-cards', {}],
  ['okey', { points: 20, colour: 'red' }],
  ['okey', { points: 20 }],
  ['okey-101', { hands: 9, rising: 'on' }],
  ['okey-101', { hands: 9 }],
  ['okey-101', { hands: 9, rising: 'no' }],
  ['okey-101', { form: 'duo', hands: 9, rising: 'no' }],
  ['okey-101', { form: 2, hands: 9, rising: 'no' }],
  ['okey', { points: 15 }],
  ['okey', {}],
  ['okey-101', { hands: 1 }],
  ['okey-101', { hands: '9' }],
  ['race-board', { tries: 2, hit: 'pass' }],
  ['race-board', { tries: 3 }],
  ['race-board', { tries: 3, hit: 'pass' }],
  ['race-board', { tries: 3, hit: 'pass', block: true }],
  ['backgammon', {}],
  ['backgammon', { target: 3 }],
  ['backgammon', { target: 2, mars: 2 }],
  ['backgammon', { target: 5, mars: 4 }],
  ['fleet', { hit: 'often' }],
  ['pisti', { target: 1 }],
  ['pisti', { target: 101, points: 20 }],
] as const)('%s refuses the settings %o', (game, options) => {
  expect(readSettings(game, { first: 0, options })).toBeNull();
  expect(readSettings(game, terms(game).settings)).not.toBeNull();
});
