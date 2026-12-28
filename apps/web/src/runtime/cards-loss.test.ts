import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import type { CardView } from '@masa/game-color-cards';
import { Storage } from '@masa/storage';
import { Table } from '../../../../packages/network/test/table';
import type { Moment } from '../../../../packages/network/test/table';
import { Cards } from './cards';
import { tableOf } from './port';
import type { Port } from './port';
import { terms } from './rules';
import type { Action } from './rules';

const decoder = new TextDecoder();
/** The real rules and dealer on the network package's table, whose pages can end anywhere. */
async function cardTable(
  size: number,
  crash: (seat: number, moment: Moment) => boolean = () => false,
) {
  const disks = Array.from(
    { length: size },
    () => new Storage(new IDBFactory()),
  );
  const seats = disks.map((_, seat) => seat);
  const table = await Table.playing(size, {
    crash,
    play: {
      terms: terms('color-cards'),
      open: (start, seat) =>
        new Cards(tableOf(start, seat, seats, disks[seat]!)!),
    },
  });
  return table;
}
const port = (table: Table, seat: number) => table.match(seat).gamePort as Port;
const view = (table: Table, seat: number) => port(table, seat).view as CardView;
async function submit(table: Table, seat: number, action: Action) {
  const match = table.match(seat);
  const { epochs, head, phase } = match.state;
  if (phase !== 'playing') return false;
  const { members, number: epoch } = epochs.at(-1)!;
  const revision = head.revision + 1;
  const at = { members, epoch, epochs, revision, start: match.start, at: 0 };
  const move = (await port(table, seat).submit(at, action))!;
  const opening = move.opening!;
  const work = match.act(move.payload, { epoch, revision, opening });
  table.track(work, seat);
  const { dead } = table.tabs.get(seat)!;
  const done = await Promise.race([work, dead]);
  await table.idle();
  return done;
}
async function turns(table: Table, count: number) {
  for (let i = 0; i < count; i++) {
    const { turn, afterDraw, end } = view(table, 0).table;
    if (end) return;
    expect(
      await submit(table, turn, { type: afterDraw ? 'pass' : 'draw' }),
      'turn of ' + turn,
    ).toBe(true);
  }
}
function expectHealthy(table: Table, seats: number[], context: string) {
  const states = seats.map((s) => table.match(s).state);
  expect(new Set(states.map((s) => s.head.hash)).size, context).toBe(1);
  expect(new Set(states.map((s) => s.phase)), context).toEqual(
    new Set(['playing']),
  );
  expect(table.violations, context).toEqual([]);
  expect(table.equivocations(), context).toEqual([]);
  expect(table.problems, context).toEqual([]);
}

/** The page of `seat` ends at its `n`th moment after `arm`. */
function fault(seat: number, n: number) {
  let left = Infinity;
  return {
    arm: () => (left = n),
    disarm: () => (left = Infinity),
    crash: (at: number) => at === seat && --left === 0,
  };
}

// Every 12th moment. All of them pass too, but take minutes.
test.each([0, 2])(
  'seat %i restarts during a move and the loss of a guest',
  async (seat) => {
    let restarts = 0;
    for (let n = 1; ; n += 12) {
      const page = fault(seat, n);
      const table = await cardTable(4, page.crash);
      const { hand } = view(table, 1);
      const comeBack = async () => {
        if (!table.crashed().includes(seat)) return false;
        page.disarm();
        table.kill(seat);
        await table.idle();
        await table.comeBack(seat);
        restarts++;
        return true;
      };
      page.arm();
      await submit(table, 0, { type: 'draw' });
      const isEarly = await comeBack();
      await table.lose(1);
      await table.goOnWithout(1);
      const isLate = await comeBack();
      if (isLate && table.view.match.epoch!.number === 1)
        await table.goOnWithout(1);
      page.disarm();
      const context = 'moment ' + n;
      expectHealthy(table, [0, 2, 3], context);
      expect(view(table, 3).table.status, context).toEqual([
        'playing',
        'removed',
        'playing',
        'playing',
      ]);
      await turns(table, 3);
      expectHealthy(table, [0, 2, 3], context);
      const text = (isLost: boolean) =>
        table.messages
          .filter(({ to }) => (to === 1) === isLost)
          .flatMap(({ items }) => items.map((item) => decoder.decode(item)))
          .join();
      expect(text(true).includes(JSON.stringify(hand)), context).toBe(true);
      expect(text(false).includes(JSON.stringify(hand)), context).toBe(false);
      if (!isEarly && !isLate) break;
    }
    expect(restarts).toBeGreaterThan(3);
  },
  60_000,
);

test('a second guest is lost before the first one is off the table', async () => {
  let both = 0;
  for (let n = 3; ; n += 6) {
    const page = fault(2, n);
    const table = await cardTable(4, page.crash);
    page.arm();
    await table.lose(1);
    await table.goOnWithout(1);
    if (!table.crashed().includes(2)) break;
    page.disarm();
    if (!table.view.match.epoch!.open) continue;
    if (table.view.match.epoch!.number === 1) continue;
    if (view(table, 0).table.status[1] === 'playing') both++;
    await table.lose(2);
    await table.goOnWithout(2);
    const context = 'moment ' + n;
    const status = ['playing', 'removed', 'removed', 'playing'];
    expect(view(table, 3).table.status, context).toEqual(status);
    await turns(table, 4);
    await table.reload(0);
    await table.idle();
    await turns(table, 2);
    expectHealthy(table, [0, 3], context);
    await submit(table, 3, { type: 'resign' });
    for (const seat of [1, 2]) {
      await table.comeBack(seat);
      expect(table.match(seat).state.result, context).toEqual({ winners: [0] });
      expect(view(table, seat).hand, context).toEqual([]);
    }
  }
  expect(both).toBeGreaterThan(0);
}, 60_000);
