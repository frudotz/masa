import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { expect, test } from 'vitest';
import { Storage } from '@masa/storage';
import { Runtime } from '../runtime';
import type { GameId, Snapshot } from '../runtime';
import { botMove } from '../runtime/bots';
import type { MatchFrame } from './feed';
import { runtimeFeed } from './runtime-feed';

function until(runtime: Runtime, check: (snapshot: Snapshot) => boolean) {
  return new Promise<Snapshot>((resolve) => {
    let stop = () => {};
    stop = runtime.subscribe((snapshot) => {
      if (!check(snapshot)) return;
      queueMicrotask(() => stop());
      resolve(snapshot);
    });
  });
}

const games: GameId[] = [
  'chess',
  'checkers',
  'fleet',
  'color-cards',
  'race-board',
];

test.each(games)(
  'a %s match against a bot runs to its end through the feed',
  async (game) => {
    const runtime = new Runtime({
      storage: new Storage(new IDBFactory()),
      thinkMs: 0,
      paced: true,
    });
    await runtime.startLocal(game, [{ name: 'A' }, { name: 'B', bot: true }]);
    const feed = runtimeFeed(runtime, { shared: false });
    const numbers: number[] = [];
    const seats = new Set<number | null>();
    feed.subscribe((frame: MatchFrame) => {
      seats.add(frame.seat);
      for (const { revision } of frame.events)
        if (revision > (numbers.at(-1) ?? 0)) numbers.push(revision);
      // The table draws, then says so. The bot waits for that.
      queueMicrotask(() => feed.shown(frame.events.at(-1)?.revision ?? 0));
    });

    for (;;) {
      const now = await until(
        runtime,
        (s) => !!s.result || (!s.busy && s.turn === s.seat),
      );
      if (now.result) break;
      const move = botMove(now.view!, now.seat!)!;
      expect(await feed.act(move)).toEqual({ ok: true });
    }

    expect(numbers.length).toBeGreaterThan(1);
    // One revision may carry two events; the table gets them numbered without a hole.
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
    expect([...seats]).toEqual([0]);
    feed.stop();
    expect(await feed.act({ type: 'resign' })).toEqual({
      ok: false,
      code: 'match-ended',
    });
    runtime.close();
  },
  60_000,
);

function fake() {
  let listener: (snapshot: Snapshot) => void = () => {};
  let snapshot: Snapshot;
  const shown: number[] = [];
  const runtime = {
    getSnapshot: () => snapshot,
    subscribe: (next: typeof listener) => {
      listener = next;
      return () => {};
    },
    act: async () => 'storage' as const,
    shown: (revision: number) => void shown.push(revision),
  };
  const send = (parts: Partial<Record<keyof Snapshot, unknown>>) => {
    snapshot = {
      room: { match: { start: 'one' } },
      view: {},
      seat: 0,
      events: [],
      revision: 1,
      busy: false,
      verdict: null,
      ...parts,
    } as unknown as Snapshot;
    listener(snapshot);
  };
  return { runtime, shown, send };
}

test('skipped revisions leave a hole, another match is ignored', () => {
  const { runtime, shown, send } = fake();
  const feed = runtimeFeed(runtime, { shared: false, match: 'one' });
  let frame: MatchFrame | null = null;
  feed.subscribe((next) => (frame = next));
  const numbers = () => frame!.events.map(({ revision }) => revision);

  send({ revision: 1 });
  send({ revision: 2, events: ['a', 'b'] });
  expect(numbers()).toEqual([1, 2]);
  send({ revision: 2, events: ['a', 'b'] });
  expect(numbers()).toEqual([1, 2]);
  send({ revision: 5, events: ['c'] });
  expect(numbers()).toEqual([1, 2, 4]);

  // Only the newest drawn state releases a bot.
  feed.shown(2);
  expect(shown).toEqual([]);
  feed.shown(4);
  expect(shown).toEqual([5]);

  send({ room: { match: { start: 'two' } }, revision: 9, events: ['d'] });
  expect(numbers()).toEqual([1, 2, 4]);
});

test('a shared device keeps the board as the last one left it', () => {
  const { runtime, send } = fake();
  const feed = runtimeFeed(runtime, { shared: true });
  let seat: number | null = null;
  feed.subscribe((frame) => (seat = frame.seat));
  send({ seat: 1 });
  send({ seat: null, revision: 2 });
  expect(seat).toBe(1);
});

test('a late fleet verdict reaches the table through the view', () => {
  const { runtime, send } = fake();
  const feed = runtimeFeed(runtime, { shared: false });
  let view: unknown;
  feed.subscribe((frame) => (view = frame.view));
  const verdict = { status: 'not-verified', winners: [], faults: [] };
  send({ view: { shots: [], verdict: null } });
  expect(view).toEqual({ shots: [], verdict: null });
  send({ view: { shots: [], verdict: null }, verdict });
  expect(view).toEqual({ shots: [], verdict });
});

test('a refused move carries the code of the runtime', async () => {
  const { runtime, send } = fake();
  const feed = runtimeFeed(runtime, { shared: false });
  send({});
  expect(await feed.act({ type: 'draw' })).toEqual({
    ok: false,
    code: 'storage',
  });
});

test('an old online feed cannot act or acknowledge a new match', async () => {
  const { runtime, shown, send } = fake();
  const feed = runtimeFeed(runtime, { shared: false, match: 'one' });
  send({});
  send({ room: { match: { start: 'two' } } });
  expect(await feed.act({ type: 'resign' })).toEqual({
    ok: false,
    code: 'match-ended',
  });
  feed.shown(0);
  expect(shown).toEqual([]);
});
