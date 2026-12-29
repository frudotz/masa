import { Authority, ENGINE_VERSION } from '@masa/game-engine';
import type { AuthorityEntry } from '@masa/game-engine';
import { gameConformance, gameSecrecy } from '@masa/test-fixtures';
import * as fc from 'fast-check';
import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  act,
  apply,
  ids,
  inventory,
  names,
  player,
  spectator,
} from './cards.test-helper';
import {
  chooseAction,
  colorCards as game,
  legalActions,
  needsShuffle,
  turnLimit,
} from './index';
import type { CardAction, CardEvent, CardFacts } from './index';

const sha256 = async (bytes: Uint8Array) =>
  new Uint8Array(createHash('sha256').update(bytes).digest());

it.each(
  [2, 3, 4, 5, 6].flatMap((n) =>
    (['no', 'yes'] as const).map((stack) => [n, stack] as const),
  ),
)('replays a complete %i-seat bot match with stacking %s', async (n, stack) => {
  const players = names.slice(0, n);
  const facts = (
    await fc.sample(fc.shuffledSubarray(ids, { minLength: 108 }), {
      seed: n,
      numRuns: 1,
    })
  )[0]!;
  const matchId = 'cards';
  const live = await Authority.create(game, sha256, {
    matchId,
    players,
    epoch: 0,
    at: 0,
    config: { players, options: { stack } },
    facts,
  });
  const checkpoint = await live.checkpoint();
  let state = checkpoint.state;
  inventory(state);
  const entries: AuthorityEntry<CardEvent>[] = [];
  while (!live.result()) {
    const { revision, epoch } = live.position;
    expect(revision).toBeLessThan(3 * turnLimit + 2 * n - 3);
    const actor = players[state.table.turn]!;
    const { view } = await live.snapshot(player(state.table.turn));
    const action = chooseAction(view)!;
    expect(action).toEqual(chooseAction(view));
    const prepared = await live.prepare(
      actor,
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
        facts: needsShuffle(state, action) ? ids : null,
      }),
    );
    if (!prepared.ok || prepared.value.duplicate)
      throw new Error('Bot action rejected');
    const { entry } = prepared.value;
    entries.push(entry);
    state = apply(state, entry.event);
    await live.applyCertified(entry);
  }
  expect(state.table.end?.reason).toBe('empty');
  const replay = await Authority.resume(game, sha256, checkpoint, entries);
  expect((await live.checkpoint()).checkpointHash).toBe(
    (await replay.checkpoint()).checkpointHash,
  );
});

it('conserves every id across arbitrary plays, draws, catches and departures', async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 2, max: 6 }),
      fc.shuffledSubarray(ids, { minLength: 108 }),
      fc.array(fc.nat(), { minLength: 60, maxLength: 150 }),
      (n, order, choices) => {
        let s = game.create({ players: names.slice(0, n) }, order);
        inventory(s);
        for (const pick of choices) {
          if (s.table.end) break;
          let seat = s.table.turn;
          const moves = legalActions(game.project(s, player(seat)));
          let action = moves[pick % moves.length]!;
          if (action.type === 'play' && pick % 2 === 0)
            action = { ...action, announce: false };
          const other = Math.floor(pick / 100) % n;
          if (pick % 67 === 0 && s.table.status[other] === 'playing') {
            seat = other;
            action = { type: 'resign' };
          } else if (
            pick % 71 === 0 &&
            other > 0 &&
            s.table.status[other] !== 'removed' &&
            s.table.status.filter((x) => x !== 'removed').length > 2
          ) {
            seat = 0;
            action = { type: 'remove-seat', seat: other };
          }
          const facts =
            action.type === 'remove-seat'
              ? { removed: other }
              : needsShuffle(s, action)
                ? order
                : null;
          s = act(s, action, seat, facts);
        }
      },
    ),
    { numRuns: 100, seed: 505 },
  );
});

it.each(['no', 'yes'] as const)(
  'bounds a hostile draw/pass loop with stacking %s',
  (stack) => {
    let state = game.create(
      { players: names.slice(0, 2), options: { stack } },
      ids,
    );
    let entries = 0;
    while (!state.table.end) {
      if (++entries > 2 * turnLimit) throw new Error('Unbounded');
      state = act(state, { type: state.table.afterDraw ? 'pass' : 'draw' });
    }
    expect(state.table.turns).toBe(turnLimit);
    expect(state.table.end.reason).toBe('limit');
  },
);

type Step = { actor: string; action: CardAction; facts: CardFacts; at: number };
function trace(order: number[]) {
  const steps: Step[] = [];
  return {
    players: names,
    config: { players: names },
    initializationFacts: order,
    steps,
  };
}
function add(
  steps: Step[],
  seat: number,
  action: CardAction,
  facts: CardFacts = null,
) {
  steps.push({ actor: names[seat]!, action, facts, at: steps.length });
}
function swap(order: number[], i: number, j: number) {
  const twin = [...order];
  [twin[i], twin[j]] = [twin[j]!, twin[i]!];
  return twin;
}

it.each([0, 1, 2, 3, 4, 5, 6])(
  'hides deal, draw, errors, reshuffle and endings from viewer %i (6 watches)',
  (seat) => {
    const viewer = seat === 6 ? spectator : player(seat);
    // Vary the number of buried cards so a rival takes the first recycled card.
    const buried = seat === 3 ? [19, 21, 23] : [19, 21];
    const prefix = [...buried, 0];
    const rest = ids.filter((i) => !prefix.includes(i));
    const order = [...rest.slice(0, 42), ...prefix, ...rest.slice(42)];
    const rival = (seat + 1) % 6;
    const start = 42 + prefix.length;
    const changed = swap(
      swap(order, rival, start + rival + 6),
      start + rival,
      start + rival + 12,
    );
    const left = trace(order),
      right = trace(changed);
    for (const t of [left, right]) {
      for (let i = 0; i <= 108 - start; i++) {
        const refill = i === 108 - start;
        add(
          t.steps,
          i % 6,
          { type: 'draw' },
          refill ? (t === left ? ids : ids.toReversed()) : null,
        );
        add(t.steps, i % 6, { type: 'pass' });
      }
      for (let i = 0; i < 5; i++) add(t.steps, i, { type: 'resign' });
    }
    gameSecrecy(game, left, right, [viewer]);
    if (seat === 6) gameConformance(game, left);
    function observe(t: typeof left) {
      let s = game.create(t.config, t.initializationFacts);
      const observations = [];
      for (const step of t.steps) {
        const view = game.project(s, viewer);
        const moves = legalActions(view);
        const errors =
          seat === 6
            ? []
            : [
                { type: 'draw' },
                { type: 'play', card: order[rival] },
                { type: 'play', card: 104, colour: 'red' },
              ].map((action) =>
                game.validate(s, action, { actor: names[seat]! }),
              );
        observations.push({ moves, errors, bot: chooseAction(view) });
        s = act(s, step.action, names.indexOf(step.actor), step.facts);
      }
      return observations;
    }
    expect(observe(left)).toEqual(observe(right));

    // Empty-hand ending. Exchange cards across two other hands.
    const winning = [1, 3, 5, 7, 9, 11, 13];
    const others = ids.filter((id) => id !== 0 && !winning.includes(id));
    const deal = winning.flatMap((id, i) => [
      id,
      ...others.slice(5 * i, 5 * i + 5),
    ]);
    const original = [...deal, 0, ...others.slice(35)];
    const rivals = [1, 2, 3, 4, 5].filter((i) => i !== seat);
    const a = trace(original),
      b = trace(swap(original, rivals[0]!, rivals[1]!));
    for (const t of [a, b])
      for (const card of winning) {
        add(t.steps, 0, { type: 'play', card, announce: card === 11 });
        if (card !== 13)
          for (let i = 1; i <= 5; i++) {
            add(t.steps, i, { type: 'draw' });
            add(t.steps, i, { type: 'pass' });
          }
      }
    gameSecrecy(game, a, b, [viewer]);
    if (seat === 6) gameConformance(game, a);
  },
);
