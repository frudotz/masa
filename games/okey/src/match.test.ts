import { Authority, ENGINE_VERSION } from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { gameConformance, gameSecrecy } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { act, inventory, names, player, spectator } from './okey.test-helper';
import {
  chooseAction,
  handLimit,
  legalActions,
  needsShuffle,
  okey as game,
  tiles,
  turnLimit,
} from './index';
import type { OkeyAction, OkeyEvent, OkeyState } from './index';

const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(bytes).digest());

// fast-check 5 samples asynchronously.
const shuffles = (seed: number, numRuns: number) =>
  fc.sample(fc.shuffledSubarray([...tiles], { minLength: tiles.length }), {
    seed,
    numRuns,
  });

it.each([1, 2, 3, 4])(
  'ends a bot match and replays it to the same checkpoint hash (seed %i)',
  async (seed) => {
    const orders = await shuffles(seed, 40);
    const matchId = 'okey';
    const config =
      seed === 4
        ? { players: names, options: { points: 20, colour: 'yes' } as const }
        : { players: names };
    const live = await Authority.create(game, sha256, {
      matchId,
      players: names,
      epoch: 0,
      at: 0,
      config,
      facts: orders[0]!,
    });
    const checkpoint = await live.checkpoint();
    let state = checkpoint.state;
    const entries: AuthorityEntry<OkeyEvent>[] = [];
    let slowest = 0;
    let deals = 0;
    while (!live.result()) {
      const { revision, epoch } = live.position;
      const seat = state.table.turn;
      const { view } = await live.snapshot(player(seat));
      const before = performance.now();
      const action = chooseAction(view)!;
      slowest = Math.max(slowest, performance.now() - before);
      expect(action).toEqual(chooseAction(view));
      const prepared = await live.prepare(
        names[seat]!,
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
    expect(Math.min(...state.table.scores)).toBeLessThanOrEqual(0);
    // Loose on purpose: a shared CI machine. Measured numbers are in docs/rules.
    expect(slowest).toBeLessThan(500);
    const replay = await Authority.resume(game, sha256, checkpoint, entries);
    expect((await live.checkpoint()).checkpointHash).toBe(
      (await replay.checkpoint()).checkpointHash,
    );
  },
);

it('conserves every tile and every view under arbitrary legal play', () => {
  fc.assert(
    fc.property(
      fc.shuffledSubarray([...tiles], { minLength: tiles.length }),
      fc.array(fc.nat(), { minLength: 50, maxLength: 200 }),
      (order, choices) => {
        let state = game.create({ players: names }, order);
        inventory(state);
        for (const pick of choices) {
          if (state.table.end) break;
          const seat = state.table.turn;
          const moves = legalActions(game.project(state, player(seat)));
          state = act(state, moves[pick % moves.length]!, seat, order);
        }
      },
    ),
    { numRuns: 50, seed: 505 },
  );
});

it.each(['no', 'yes'] as const)(
  'ends when players only ever take the discard with colour %s',
  (colour) => {
    let state = game.create(
      { players: names, points: 1, options: { points: 20, colour } },
      tiles,
    );
    let entries = 0;
    while (state.table.phase !== 'over') {
      expect(++entries).toBeLessThanOrEqual(2 * turnLimit);
      const moves = legalActions(game.project(state, player(state.table.turn)));
      const take = moves.find((a) => a.type === 'take');
      state = act(
        state,
        take ??
          (state.table.phase === 'draw'
            ? moves.at(-1)!
            : moves.findLast((a) => a.type === 'discard')!),
      );
    }
    expect(state.table.result!.reason).toBe('limit');
  },
);

it.each(['no', 'yes'] as const)(
  'ends drawn hands at the hand limit with colour %s',
  (colour) => {
    let state = game.create(
      { players: names, options: { points: 20, colour } },
      tiles,
    );
    state = { ...state, table: { ...state.table, turns: turnLimit - 1 } };
    while (!state.table.end) {
      if (state.table.phase === 'over') state = act(state, { type: 'deal' });
      const last = state.hands[state.table.turn]!.at(-1)!;
      state = {
        ...state,
        table: { ...state.table, turns: turnLimit - 1 },
      };
      state = act(state, { type: 'discard', tile: last });
    }
    expect(state.table.hand).toBe(handLimit);
    expect(state.table.scores).toEqual(Array(4).fill(20));
  },
);

type Step = {
  actor: string;
  action: OkeyAction;
  facts: readonly number[] | null;
  at: number;
};

/** A bot match from a shuffle, with the twin's facts put in the same places. */
function trace(orders: readonly (readonly number[])[], length: number) {
  let state: OkeyState = game.create({ players: names }, orders[0]!);
  const steps: Step[] = [];
  let deals = 0;
  while (steps.length < length && !state.table.end) {
    const seat = state.table.turn;
    const action = chooseAction(game.project(state, player(seat)))!;
    const facts = needsShuffle(action) ? orders[++deals]! : null;
    steps.push({ actor: names[seat]!, action, facts, at: steps.length });
    state = act(state, action, seat, facts ?? tiles);
  }
  return {
    players: names,
    config: { players: names },
    initializationFacts: orders[0]!,
    steps,
  };
}

it.each([1, 2, 3])(
  'passes the SDK conformance replay (seed %i)',
  async (seed) =>
    gameConformance(game, trace(await shuffles(seed + 10, 40), 400)),
);

function swap(order: readonly number[], a: number, b: number) {
  const twin = [...order];
  [twin[a], twin[b]] = [twin[b]!, twin[a]!];
  return twin;
}

// In the second hand seat 1 holds fifteen.
const dealtNext = (seat: number) => [0, 14, 29, 43][seat % 4]!;

// Deal order: seat 0 gets 0..14, seats 1..3 the next fourteen each, then 57 is
// the indicator and the pile starts at 58.
const dealt = (seat: number) => (seat === 0 ? 0 : 1 + 14 * seat);

it.each([0, 1, 2, 3, 4])(
  'hides other hands and the pile from viewer %i (4 watches)',
  async (seat) => {
    const viewer = seat === 4 ? spectator : player(seat);
    const order = [...(await shuffles(21, 1))[0]!];
    if (order[57]! >= 104) [order[57], order[0]] = [order[0]!, order[57]!];
    const [a, b] = [0, 1, 2, 3].filter((other) => other !== seat);
    for (const twin of [
      // Two rivals exchange a tile.
      swap(order, dealt(a!), dealt(b!)),
      // A rival's tile trades places with one deep in the pile.
      swap(order, dealt(a!), 100),
      // The pile is in another order.
      swap(order, 99, 101),
    ]) {
      // The same public moves: each player draws and throws what was drawn.
      const steps: Step[] = [];
      let left = game.create({ players: names }, order);
      let right = game.create({ players: names }, twin);
      // Only tiles that both deals gave the player are thrown.
      for (let i = 0; i < 24; i++) {
        const turn = left.table.turn;
        const common = left.hands[turn]!.filter((tile) =>
          right.hands[turn]!.includes(tile),
        );
        const fresh = left.table.phase === 'draw' ? left.stock[0]! : null;
        const action: OkeyAction =
          fresh === null
            ? {
                type: 'discard',
                tile: common.at(-1)!,
              }
            : { type: 'draw' };
        steps.push({ actor: names[turn]!, action, facts: null, at: i });
        left = act(left, action);
        right = act(right, action);
      }
      const base = { players: names, config: { players: names }, steps };
      gameSecrecy(
        game,
        { ...base, initializationFacts: order },
        { ...base, initializationFacts: twin },
        [viewer],
      );
      const moves = (facts: number[]) => {
        let state = game.create({ players: names }, facts);
        return steps.map((step) => {
          const view = game.project(state, viewer);
          state = act(state, step.action);
          return [legalActions(view), chooseAction(view)];
        });
      };
      expect(moves(order)).toEqual(moves(twin));
    }
  },
);

it.each([1, 2, 3, 4])(
  'keeps the losing hands and the next deal from viewer %i (4 watches)',
  (seat) => {
    // Seat 0 wins at once; the losers never show their tiles.
    const viewer = seat === 4 ? spectator : player(seat);
    const winning = [
      ...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [n - 1, n + 51]),
      12,
    ];
    const rest = tiles.filter((tile) => !winning.includes(tile));
    const order = [...winning, ...rest];
    const [a, b] = [1, 2, 3].filter((other) => other !== seat);
    // The second shuffle differs in the pile and in a hand the viewer lacks.
    // Seat 1 starts it, so the swapped position is in another player's hand.
    const next = [...tiles];
    const elsewhere = swap(
      next,
      seat === 4 ? 0 : (dealtNext(seat) + 20) % 57,
      100,
    );
    const see = (first: number[], second: readonly number[]) => {
      let state = game.create({ players: names }, first);
      const seen: unknown[] = [game.project(state, viewer)];
      const step = (action: OkeyAction, facts: readonly number[] | null) => {
        const decided = game.decide(state, action, { actor: 'A' }, facts);
        if (!decided.ok) throw new Error(decided.code);
        state = game.reduce(state, decided.value, 0);
        seen.push(
          game.projectEvent(decided.value, viewer),
          game.project(state, viewer),
        );
      };
      const finish = legalActions(game.project(state, player(0))).find(
        (action) => action.type === 'finish',
      )!;
      step(finish, null);
      step({ type: 'deal' }, second);
      return seen;
    };
    expect(see(order, next)).toEqual(
      see(swap(order, dealt(a!), dealt(b!)), elsewhere),
    );
  },
);
