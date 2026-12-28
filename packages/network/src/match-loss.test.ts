import { describe, expect, test } from 'vitest';
import { ABSENCE_MS, AGREEMENT_MS } from './match';
import { agreement, Table } from '../test/table';
import type { Moment } from '../test/table';

const phase = (table: Table, seat: number) => table.match(seat).state.phase;
const heads = (table: Table) =>
  new Set(agreement(table).map(({ head }) => head)).size;

describe('a lost seat', () => {
  test('pauses the match at once and it goes on after a return', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    await table.lose(1);
    expect([phase(table, 0), phase(table, 2)]).toEqual(['paused', 'paused']);
    expect(await table.act(2)).toBe(false);
    await table.comeBack(1);
    await table.play();
    expect(table.match(2).state.result).not.toBeNull();
    expect(table.match(0).state.epochs).toHaveLength(1);
  });

  test('a proposal that arrives during a pause gets its vote afterwards', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    const away = [
      { seat: 1, since: table.clock.now(), gone: false, asked: [] },
    ];
    const view = { ...table.view, you: 2 };
    // Only seat 2 believes that seat 1 is away.
    await table.match(2).observe({
      view: { ...view, match: { ...view.match, away } },
      online: true,
    });
    await table.act(1);
    expect(table.match(0).state.head.revision).toBe(1);
    expect(table.match(2).state.seen).toHaveLength(1);
    await table.match(2).observe({ view, online: true });
    await table.idle();
    expect(table.match(0).state.head.revision).toBe(2);
    expect(heads(table)).toBe(1);
  });

  test('a guest out of three: the others continue to the result', async () => {
    const table = await Table.playing(3);
    await table.play(4);
    await table.lose(2);
    await table.goOnWithout(2);
    expect(table.match(0).state.epochs.at(-1)).toMatchObject({
      number: 2,
      members: [0, 1],
      authority: 0,
    });
    await table.play();
    expect(table.match(1).state.result?.winners).toHaveLength(1);
    expect(heads(table)).toBe(1);
    expect(table.violations).toEqual([]);
    expect(table.equivocations()).toEqual([]);

    // The removed seat comes back to watch: it gets every row, and signs nothing.
    const before = table.signed.length;
    await table.comeBack(2);
    expect(phase(table, 2)).toBe('removed');
    expect(table.match(2).state.result).toEqual(table.match(0).state.result);
    expect(table.signed.slice(before).filter(({ seat }) => seat === 2)).toEqual(
      [],
    );
  });

  test('messages of the old epoch do nothing in the new one', async () => {
    const table = await Table.playing(3);
    await table.play(1);
    await table.act(1);
    const old = table.messages.filter(({ from }) => from !== 0);
    await table.lose(2);
    await table.goOnWithout(2);
    const { head, votes, seen } = table.match(0).state;
    for (const { from, items } of old) table.post(from, 0, items);
    await table.idle();
    expect(table.match(0).state).toMatchObject({ head, votes, seen });
    // The vote of the removed seat is not needed and does not count.
    await table.play(3);
    const proof = table.match(0).state.headProof!;
    expect(proof.epoch).toBe(2);
    expect(proof.signatures.map(({ seat }) => seat)).toEqual([0, 1]);
  });
});

/** The page of `seat` ends at its `n`th moment after `arm`. */
function fault(seat: number, n: number) {
  let left = Infinity;
  return {
    arm: () => (left = n),
    disarm: () => (left = Infinity),
    crash: (at: number, moment: Moment) =>
      at === seat && moment !== undefined && --left === 0,
  };
}

/**
 * Runs a case for the 1st, 2nd, ... moment until the page no longer reaches that moment. With `part`
 * 0 or 1 it is every second moment, so that a slow computer has two smaller tests.
 */
async function eachMoment(
  run: (n: number) => Promise<boolean>,
  part: 0 | 1 | null = null,
) {
  const batch = 8;
  const step = part === null ? 1 : 2;
  for (let from = 1 + (part ?? 0); ; from += batch * step) {
    const numbers = Array.from(
      { length: batch },
      (_, index) => from + index * step,
    );
    const crashed = await Promise.all(numbers.map(run));
    if (crashed.includes(false))
      return from + crashed.indexOf(false) * step - 1;
  }
}

describe('at any moment of a move', () => {
  test.each([0, 1] as const)(
    'the host is lost for good, and no committed move with it (%i of 2)',
    async (part) => {
      const moments = await eachMoment(async (n) => {
        const page = fault(0, n);
        const table = await Table.playing(3, { crash: page.crash });
        await table.play(1);
        page.arm();
        await table.act(1);
        const crashed = table.crashed().includes(0);
        const context = 'moment ' + n;
        const committed = Math.max(
          ...[1, 2].map((seat) => table.match(seat).state.head.revision),
        );
        await table.lose(0);
        await table.goOnWithout(0);
        for (const seat of [1, 2]) {
          const { state } = table.match(seat);
          expect(state.epochs.at(-1), context).toMatchObject({
            number: 2,
            authority: 1,
          });
          expect(state.phase, context).toBe('playing');
          expect(state.head.revision, context).toBeGreaterThanOrEqual(
            committed,
          );
        }
        await table.play(3);
        expect(heads(table), context).toBe(1);
        expect(table.violations, context).toEqual([]);
        expect(table.equivocations(), context).toEqual([]);
        return crashed;
      }, part);
      expect(moments).toBeGreaterThan(8);
    },
    30_000,
  );

  test.each([1, 2])(
    'seat %i reloads during the change of members',
    async (seat) => {
      const moments = await eachMoment(async (n) => {
        const page = fault(seat, n);
        const table = await Table.playing(3, { crash: page.crash });
        await table.play(2);
        await table.lose(0);
        page.arm();
        await table.goOnWithout(0);
        const crashed = table.crashed().includes(seat);
        page.disarm();
        if (crashed) {
          table.kill(seat);
          await table.idle();
          await table.comeBack(seat);
          // The choice of the player is gone with the page, so the window is shown again.
          if (table.view.match.epoch!.number === 1) await table.goOnWithout(0);
        }
        const context = `seat ${seat}, moment ${n}`;
        await table.play(3);
        expect(table.match(1).state.epochs, context).toHaveLength(2);
        // Two moves, three more, and the skipped turns of the lost seat.
        expect(
          table.match(1).state.head.revision,
          context,
        ).toBeGreaterThanOrEqual(5);
        expect(heads(table), context).toBe(1);
        expect(table.violations, context).toEqual([]);
        expect(table.equivocations(), context).toEqual([]);
        return crashed;
      });
      expect(moments).toBeGreaterThan(8);
    },
    30_000,
  );
});

describe('time limits', () => {
  const wait = async (table: Table, ms: number) => {
    table.clock.advance(ms);
    await table.idle();
  };

  test('a second loss waits too, and the match ends only at the limit', async () => {
    const table = await Table.playing(4);
    await table.play(1);
    await table.lose(3);
    await wait(table, 60_000);
    await table.lose(2);
    expect(table.match(0).state.absent).toEqual([3, 2]);
    await wait(table, ABSENCE_MS - 60_000 - 1);
    expect(phase(table, 0)).toBe('paused');
    await wait(table, 5_001);
    expect(table.match(0).state.endReason).toBe('timeout');
    expect(table.match(1).state.endReason).toBe('timeout');
  });

  test('both come back in time, and the old limit is gone', async () => {
    const table = await Table.playing(4);
    await table.lose(3);
    await table.lose(2);
    await wait(table, 100_000);
    await table.comeBack(2);
    expect(phase(table, 0)).toBe('paused');
    await table.comeBack(3);
    await wait(table, 2 * ABSENCE_MS);
    expect(phase(table, 0)).toBe('playing');
    await table.play();
    expect(table.match(3).state.result).not.toBeNull();
  });

  test('a second loss during the change of members waits for a return', async () => {
    const table = await Table.playing(4);
    await table.play(2);
    await table.lose(3);
    await table.lose(2);
    table.tell({
      away: table.view.match.away.filter(({ seat }) => seat === 3),
    });
    // Seat 2 is not linked, so its consent and base are missing.
    await table.goOnWithout(3);
    expect(table.match(0).state.epochs).toHaveLength(1);
    await table.comeBack(2);
    await table.goOnWithout(3);
    expect(table.match(0).state.epochs).toHaveLength(2);
    await table.play();
    expect(table.match(2).state.result).not.toBeNull();
  });

  test('nobody agrees: the match ends after 30 s', async () => {
    const table = await Table.playing(3);
    await table.lose(2);
    await wait(table, 30_000);
    table.tell({ removal: { seat: 2, since: table.clock.now() } });
    await table.match(0).agree(2);
    await wait(table, AGREEMENT_MS + 4_999);
    expect(phase(table, 1)).toBe('paused');
    await wait(table, 2);
    expect(table.match(1).state.endReason).toBe('timeout');
  });

  test('two seats: no early choice, then the end', async () => {
    const table = await Table.playing(2);
    await table.play(1);
    await table.lose(1);
    table.tell({ removal: { seat: 1, since: table.clock.now() } });
    await table.idle();
    expect(table.match(0).state.removable).toBeNull();
    await wait(table, ABSENCE_MS + 5_000);
    expect(table.match(0).state.endReason).toBe('timeout');
  });

  test('a finished match does not end again', async () => {
    const table = await Table.playing(2);
    await table.play();
    await table.lose(1);
    await wait(table, 2 * ABSENCE_MS);
    expect(table.match(0).state).toMatchObject({ endReason: null });
    expect(table.match(0).state.result).not.toBeNull();
  });

  test('without the room service a pause still ends by the own clock', async () => {
    const table = await Table.playing(2);
    table.online = false;
    table.show();
    await table.play(2);
    table.kill(1);
    await table.idle();
    expect(phase(table, 0)).toBe('paused');
    await wait(table, ABSENCE_MS + 5_000);
    expect(table.match(0).state.endReason).toBe('timeout');
  });
});
