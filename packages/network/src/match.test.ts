import { describe, expect, test } from 'vitest';
import { agreement, Table } from '../test/table';
import type { Moment } from '../test/table';

const same = (table: Table) =>
  new Set(agreement(table).map(({ head }) => head)).size === 1;

describe('a match in normal play', () => {
  test('runs to one result that every seat has', async () => {
    const table = await Table.playing(3);
    await table.play();
    const results = [0, 1, 2].map((seat) => table.match(seat).state.result);
    expect(results[0]?.winners).toHaveLength(1);
    expect(new Set(results.map((item) => JSON.stringify(item))).size).toBe(1);
    expect(same(table)).toBe(true);
    for (const { revision, applied } of agreement(table))
      expect(applied).toBe(revision);
    expect(table.violations).toEqual([]);
    expect(table.equivocations()).toEqual([]);
  });

  test('costs seats + 2 sends for a guest move, counting a broadcast once', async () => {
    for (const size of [2, 3, 4]) {
      const table = await Table.playing(size);
      await table.play(1);
      table.messages.length = 0;
      expect(table.game(0).turn).toBe(1);
      await table.act(1);
      const guests = table.messages.filter(({ from }) => from !== 0).length;
      const hub = table.messages.filter(
        ({ from, to }) => from === 0 && to === 1,
      );
      expect(guests + hub.length).toBe(size + 2);
    }
  });

  test('a move that the rules refuse is taken back', async () => {
    const table = await Table.playing(2);
    await table.act(1);
    expect(table.match(1).refusals).toBe(1);
    expect(table.match(1).action).toBeNull();
    expect(table.match(0).state.head.revision).toBe(0);
    await table.play(2);
    expect(table.match(1).state.head.revision).toBe(2);
  });

  test('a repeated action has one effect, also after a reload of the host', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    await table.act(1);
    const action = table.messages.find(
      ({ from, items }) =>
        from === 1 && new TextDecoder().decode(items[0]).includes('"ACTION"'),
    )!;
    for (let times = 0; times < 3; times++) table.post(1, 0, action.items);
    await table.idle();
    await table.reload(0);
    table.post(1, 0, action.items);
    await table.idle();
    expect(table.match(0).state.head.revision).toBe(2);
    expect(table.game(0).state.positions).toEqual([3, 3, 0]);
    expect(same(table)).toBe(true);
  });
});

/** Ends the page of `seat` at its `n`th moment after `arm`. */
function crashAt(seat: number, n: number) {
  let left = Infinity;
  const seen: Moment[] = [];
  return {
    arm: () => (left = n),
    disarm: () => (left = Infinity),
    seen,
    crash(at: number, moment: Moment) {
      if (at !== seat || left === Infinity) return false;
      seen.push(moment);
      return --left === 0;
    },
  };
}

describe('a page that ends at any await', () => {
  // The move comes from seat 1. Seat 0 is the authority.
  test.each([
    ['authority', 0],
    ['mover', 1],
    ['other guest', 2],
  ] as const)(
    'the %s goes on from its durable state',
    async (_, seat) => {
      const moments = new Set<Moment>();
      let steps = 0;
      const run = async (n: number): Promise<boolean> => {
        const fault = crashAt(seat, n);
        const table = await Table.playing(3, { crash: fault.crash });
        await table.play(1);
        fault.arm();
        await table.act(1);
        const crashed = table.crashed().length > 0;
        fault.disarm();
        for (const moment of fault.seen) moments.add(moment);
        if (crashed) {
          await table.reload(seat);
          await table.idle();
          // The page ended before the move was stored, so the player moves again.
          if (table.match(0).state.head.revision === 1) await table.act(1);
        }
        const context = `moment ${n}: ${fault.seen.at(-1)}`;
        expect(table.match(0).state.head.revision, context).toBe(2);
        expect(same(table), context).toBe(true);
        expect(table.game(seat).state.positions, context).toEqual([3, 3, 0]);
        expect(table.violations, context).toEqual([]);
        expect(table.equivocations(), context).toEqual([]);
        await table.play(1);
        expect(table.match(1).state.head.revision, context).toBe(3);
        return crashed;
      };
      while (await run(++steps));
      expect(steps).toBeGreaterThan(8);
      expect([...moments].sort()).toEqual(
        ['load', 'save', 'saved', 'send', 'sign', 'signed'].sort(),
      );
    },
    60_000,
  );
});

test('open games refuse private openings and stale submissions', async () => {
  const table = await Table.playing(3);
  await table.play(1);
  const match = table.match(1);
  const at = { epoch: 1, revision: 2, opening: 'private-marker' };
  const move = { type: 'roll' };
  expect(await match.act(move, { epoch: 1, revision: 1 })).toBe(false);
  // Open games allow migrations so cannot have private openings.
  expect(await match.act(move, at)).toBe(false);
  expect(match.action).toBeNull();
});
