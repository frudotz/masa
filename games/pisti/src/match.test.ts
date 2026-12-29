import { Authority, ENGINE_VERSION } from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { gameConformance } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import {
  act,
  checkFaceUp,
  id,
  ids,
  inventory,
  names,
  player,
  position,
  spectator,
} from './pisti.test-helper';
import {
  chooseAction,
  handLimit,
  legalActions,
  needsShuffle,
  pisti as game,
} from './index';
import type { PistiAction, PistiEvent, PistiState } from './index';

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

it.each([2, 4])(
  'ends a %i-player bot match and replays it to the same checkpoint hash',
  async (count) => {
    const players = names.slice(0, count);
    const orders = await shuffles(40 + count, 60);
    const matchId = 'pisti';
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
    const entries: AuthorityEntry<PistiEvent>[] = [];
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
  },
);

it('conserves every card and every view under arbitrary legal play', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 1 }),
      fc.shuffledSubarray([...ids], { minLength: ids.length }),
      fc.array(fc.nat(), { minLength: 60, maxLength: 240 }),
      (pickCount, order, choices) => {
        const players = pickCount === 0 ? names.slice(0, 2) : names;
        let state = game.create({ players }, order);
        inventory(state);
        for (const pick of choices) {
          if (state.table.end) break;
          const seat = state.table.turn;
          const moves = legalActions(game.project(state, player(seat)));
          const action = moves[pick % moves.length]!;
          state = act(state, action, seat, order);
          checkFaceUp(state);
        }
      },
    ),
    { numRuns: 60, seed: 505 },
  );
});

type Step = {
  actor: string;
  action: PistiAction;
  facts: readonly number[] | null;
  at: number;
};

/** A bot match from a shuffle, with the twin's facts put in the same places. */
function trace(orders: readonly (readonly number[])[], length: number) {
  let state: PistiState = game.create(
    { players: names.slice(0, 2) },
    orders[0]!,
  );
  const steps: Step[] = [];
  let deals = 0;
  while (steps.length < length && !state.table.end) {
    const seat = state.table.turn;
    const action = chooseAction(game.project(state, player(seat)))!;
    const facts = needsShuffle(action) ? orders[++deals]! : null;
    steps.push({ actor: names[seat]!, action, facts, at: steps.length });
    state = act(state, action, seat, facts ?? ids);
  }
  return {
    players: names.slice(0, 2),
    config: { players: names.slice(0, 2) },
    initializationFacts: orders[0]!,
    steps,
  };
}

it('passes the SDK conformance replay', async () => {
  gameConformance(game, trace(await shuffles(77, 20), 300));
});

it('hides hidden centre cards, other hands and the stock order', () => {
  const top = id('spades', 8);
  const hiddenA = [id('spades', 3), id('spades', 4), id('spades', 6)];
  const hiddenB = [id('hearts', 3), id('hearts', 4), id('hearts', 6)];
  const base = {
    hands: [
      [id('clubs', 8), id('clubs', 3)],
      [id('diamonds', 5), id('diamonds', 6)],
    ],
    faceUp: [top],
  };
  const make = (hidden: number[], stock: number[]) =>
    position({ ...base, pile: [...hidden, top], centreHidden: hidden, stock });
  const a = make(hiddenA, hiddenB);
  const b = make(hiddenB, hiddenA);
  for (const state of [a, b]) {
    expect(game.project(state, player(0)).known).toEqual([]);
    expect(game.project(state, player(1)).known).toEqual([]);
    expect(game.project(state, spectator).known).toEqual([]);
  }
  expect(game.project(a, player(1))).toEqual(game.project(b, player(1)));
  expect(game.project(a, spectator)).toEqual(game.project(b, spectator));

  // The captor legitimately learns the hidden cards; nobody else does.
  const capA = act(a, { type: 'play', card: id('clubs', 8) });
  const capB = act(b, { type: 'play', card: id('clubs', 8) });
  expect(game.project(capA, player(0)).known).toEqual(hiddenA);
  expect(game.project(capB, player(0)).known).toEqual(hiddenB);
  expect(game.project(capA, player(1))).toEqual(game.project(capB, player(1)));
  expect(game.project(capA, spectator)).toEqual(game.project(capB, spectator));

  // Another player's hand and the stock order stay out of seat 0's view.
  const other = position({
    hands: [
      [id('clubs', 8), id('clubs', 3)],
      [id('hearts', 12), id('hearts', 13)],
    ],
    pile: [...hiddenA, top],
    centreHidden: hiddenA,
    stock: [...hiddenB].reverse(),
    faceUp: [top],
  });
  expect(game.project(other, player(0)).hand).toEqual(base.hands[0]);
  expect(game.project(other, player(0)).table).toEqual(
    game.project(a, player(0)).table,
  );
  expect(game.project(other, spectator).hand).toEqual([]);
});

it('ends random matches and beats a random player clearly over 400 matches', () => {
  let botWins = 0;
  const matches = 400;
  for (let i = 0; i < matches; i++) {
    const random = generator(7919 * (i + 1) + 2);
    const botSeat = i % 2;
    const players = names.slice(0, 2);
    let state = game.create({ players }, shuffled(random));
    let guard = 0;
    while (!state.table.end) {
      if (++guard > handLimit * 60 + 100) throw new Error('Unbounded match');
      const seat = state.table.turn;
      const view = game.project(state, player(seat));
      let action: PistiAction;
      const moves = legalActions(view);
      if (state.table.phase === 'over' || seat === botSeat)
        action = chooseAction(view)!;
      else action = moves[random(moves.length)]!;
      state = act(
        state,
        action,
        seat,
        state.table.phase === 'over' ? shuffled(random) : ids,
      );
    }
    const winners = state.table.end.winners;
    if (winners.includes(botSeat)) botWins += 1 / winners.length;
  }
  // Measured with this seeded line-up in docs/rules/pisti.md; keep a margin.
  expect(botWins / matches).toBeGreaterThan(0.8);
});

it('measures a median bot decision well under five milliseconds', () => {
  const times: number[] = [];
  const players = names.slice(0, 2);
  let state = game.create({ players }, ids);
  let guard = 0;
  while (!state.table.end && times.length < 300) {
    if (++guard > 10_000) break;
    const seat = state.table.turn;
    const view = game.project(state, player(seat));
    const before = performance.now();
    const action = chooseAction(view)!;
    times.push(performance.now() - before);
    state = act(state, action, seat, ids);
  }
  times.sort((x, y) => x - y);
  expect(times.length).toBeGreaterThan(100);
  expect(times[Math.floor(times.length / 2)]!).toBeLessThan(5);
});
