import { deepStrictEqual, strictEqual } from 'node:assert';
import { createHash } from 'node:crypto';
import { Authority, ENGINE_VERSION } from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { gameConformance, gameSecrecy } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  act,
  event,
  ids,
  player,
  players,
  spectator,
  start,
  view,
} from './batak.test-helper';
import {
  batak as game,
  chooseAction,
  legalActions,
  needsShuffle,
  suitOf,
} from './index';
import type { BatakAction, BatakState, BatakEvent } from './index';

function inventory({ hands, table }: BatakState) {
  deepStrictEqual(
    [...hands.flat(), ...table.played.map((p) => p.card)].sort((a, b) => a - b),
    ids,
  );
  deepStrictEqual(
    table.sizes,
    hands.map((h) => h.length),
  );
  strictEqual(
    table.tricks.reduce((a, b) => a + b, 0) * 4 + table.trick.length,
    table.played.length,
  );
  hands.forEach((hand, i) =>
    strictEqual(
      hand.some((c) => table.voids[i]!.includes(suitOf(c))),
      false,
    ),
  );
}
const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(bytes).digest());

// fast-check 5 samples asynchronously.
const shuffles = (seed: number, numRuns: number) =>
  fc.sample(fc.shuffledSubarray([...ids], { minLength: ids.length }), {
    seed,
    numRuns,
  });

function generator(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) % sides;
  };
}

function shuffled(random: (sides: number) => number): number[] {
  const list = [...ids];
  for (let i = list.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

it('ends a four-player bot match and replays it to the same checkpoint hash', async () => {
  const orders = await shuffles(44, 11);
  const matchId = 'batak';
  const config = { players };
  const live = await Authority.create(game, sha256, {
    matchId,
    players,
    epoch: 0,
    at: 0,
    config,
    facts: orders[0]!,
  });
  const checkpoint = await live.checkpoint();
  let state = checkpoint.state;
  const entries: AuthorityEntry<BatakEvent>[] = [];
  let deals = 0;
  while (!live.result()) {
    const { revision, epoch } = live.position;
    const seat = state.table.turn;
    const { view } = await live.snapshot(player(seat));
    const action = chooseAction(view)!;
    expect(action).toEqual(chooseAction(view));
    const prepared = await live.prepare(
      players[seat]!,
      {
        version: ENGINE_VERSION,
        matchId,
        epoch,
        expectedRevision: revision,
        actionId: revision + 1,
        action,
      },
      () => ({
        at: revision,
        facts: needsShuffle(action) ? orders[++deals]! : null,
      }),
    );
    if (!prepared.ok || prepared.value.duplicate)
      throw new Error('Bot action rejected');
    const { entry } = prepared.value;
    entries.push(entry);
    state = game.reduce(state, entry.event, revision);
    inventory(state);
    await live.applyCertified(entry);
  }
  expect(state.table.end?.reason).toBe('score');
  const replay = await Authority.resume(game, sha256, checkpoint, entries);
  expect((await live.checkpoint()).checkpointHash).toBe(
    (await replay.checkpoint()).checkpointHash,
  );
});

it('ends random matches, preserving every card and every viewer through new deals', () => {
  fc.assert(
    fc.property(
      fc.shuffledSubarray(ids, { minLength: 52 }),
      fc.integer(),
      (order, seed) => {
        const random = generator(seed);
        let state = game.create({ players, first: random(4) }, order);
        inventory(state);
        const viewers = [...players.map((_, i) => player(i)), spectator];
        for (let i = 0; i < 726 && !state.table.end; i++) {
          const moves = legalActions(view(state));
          const action = moves[random(moves.length)]!;
          const e = event(
            state,
            action,
            state.table.turn,
            needsShuffle(action) ? shuffled(random) : ids,
          );
          const next = game.reduce(state, e, i);
          inventory(next);
          for (const viewer of viewers) {
            const projected = game.projectEvent(e, viewer);
            const snapshot = game.project(next, viewer);
            deepStrictEqual(
              game.reduceView(game.project(state, viewer), projected, i),
              snapshot,
            );
            deepStrictEqual(
              projected.hand,
              needsShuffle(action) ? snapshot.hand : null,
            );
          }
          state = next;
        }
        strictEqual(state.table.hand, 11);
        strictEqual(state.table.end?.reason, 'score');
      },
    ),
    { seed: 505, numRuns: 20 },
  );
});

it('replays through a second deal and hides twin opponents in snapshots and events', () => {
  const steps: {
    actor: string;
    action: BatakAction;
    facts: number[] | null;
    at: number;
  }[] = [];
  let state = start();
  while (state.table.hand === 1 || state.table.played.length < 4) {
    const action = legalActions(view(state))[0]!;
    steps.push({
      actor: players[state.table.turn]!,
      action,
      facts: needsShuffle(action) ? ids : null,
      at: steps.length,
    });
    state = act(state, action);
  }
  const trace = {
    players,
    config: { players },
    initializationFacts: ids,
    steps,
  };
  gameConformance(game, trace);
  const twin = [...ids];
  [twin[37], twin[50]] = [50, 37];
  const unaware = [
    player(0),
    player(1),
    spectator,
    { kind: 'player', playerId: 'unknown' } as const,
  ];
  gameSecrecy(
    game,
    trace,
    {
      ...trace,
      steps: steps.map((s) => (s.facts ? { ...s, facts: twin } : s)),
    },
    unaware,
  );
  const first = { ...trace, steps: steps.slice(0, 9) };
  gameSecrecy(game, first, { ...first, initializationFacts: twin }, unaware);
});

it('passes with weak cards, selects a long trump and avoids a known ruff', () => {
  const opening = view(start());
  expect(
    chooseAction({
      ...opening,
      hand: [1, 2, 3, 4, 14, 15, 16, 27, 28, 29, 40, 41, 42],
    }),
  ).toEqual({ type: 'pass' });
  expect(chooseAction(opening)).toEqual({ type: 'bid', bid: 5 });
  expect(chooseAction(view(act(start(), { type: 'bid', bid: 13 })))).toEqual({
    type: 'trump',
    suit: 'spades',
  });
  const table = {
    ...opening.table,
    phase: 'playing' as const,
    trump: 'clubs' as const,
    bidder: 1,
    bid: 6,
    broken: true,
  };
  const position = { ...opening, table, hand: [0, 25] };
  expect(chooseAction(position)).toEqual({ type: 'play', card: 0 });
  expect(
    chooseAction({
      ...position,
      table: { ...table, voids: [[], ['spades'], [], []] },
    }),
  ).toEqual({ type: 'play', card: 25 });
  expect(
    chooseAction({
      ...position,
      table: { ...table, played: [{ seat: 2, card: 13 }] },
    }),
  ).toEqual({ type: 'play', card: 25 });
});

it.each([0, 100, 200, 300])(
  'beats three uniform legal players in 100 matches starting at %i',
  (offset) => {
    let wins = 0;
    for (let i = offset; i < offset + 100; i++) {
      const random = generator(7919 * (i + 1) + 4);
      const bot = i % 4;
      let state = game.create({ players }, shuffled(random));
      let guard = 0;
      while (!state.table.end) {
        if (++guard > 726) throw new Error('Unbounded match');
        const seat = state.table.turn;
        const current = view(state);
        const moves = legalActions(current);
        const action =
          seat === bot ? chooseAction(current)! : moves[random(moves.length)]!;
        state = act(
          state,
          action,
          seat,
          needsShuffle(action) ? shuffled(random) : ids,
        );
      }
      const { winners } = state.table.end;
      if (winners.includes(bot)) wins += 1 / winners.length;
    }
    expect(wins).toBeGreaterThan(65);
  },
);
