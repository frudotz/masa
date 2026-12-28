import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { canonicalBytes } from '@masa/game-engine';
import { cardIds, gameSecrecy, toyDraw } from './index';
import type { DrawState, DrawEvent } from './index';
import {
  newDraw,
  player,
  request,
  roster,
  settings,
  spectator,
} from './test-support.test-helper';

const actors = fc.integer({ min: 2, max: 6 }).map(roster);
const decks = fc.shuffledSubarray([...cardIds], {
  minLength: cardIds.length,
  maxLength: cardIds.length,
});

test('R-05.7 ordinary draws leave opponent and spectator snapshots and events indistinguishable', async () => {
  await fc.assert(
    fc.asyncProperty(actors, decks, fc.nat(), async (players, deck, n) => {
      const viewer =
        n % 2 === 0
          ? spectator
          : player(players[1 + (n % (players.length - 1))]!);
      const swapped = [
        deck[players.length]!,
        ...deck.slice(1, players.length),
        deck[0]!,
        ...deck.slice(players.length + 1),
      ];
      const left = await newDraw(players, deck);
      const right = await newDraw(players, swapped);
      expect(canonicalBytes(await left.snapshot(viewer))).toEqual(
        canonicalBytes(await right.snapshot(viewer)),
      );
      for (let index = 0; index <= players.length; index++) {
        const actor = players[index % players.length]!;
        const results = await Promise.all(
          [left, right].map(async (engine) => {
            const next = await engine.prepare(
              actor,
              request(engine.position, index + 1, { type: 'draw' }),
              () => ({ at: index + 1, facts: null }),
            );
            if (!next.ok || next.value.duplicate)
              throw new Error('Unexpected invalid draw');
            await engine.applyCertified(next.value.entry);
            return {
              public: await next.value.forViewer(viewer),
              private: next.value.entry,
            };
          }),
        );
        if (actor === players[0])
          expect(results[0]?.private.event).not.toEqual(
            results[1]?.private.event,
          );
        expect(canonicalBytes(results[0]?.public)).toEqual(
          canonicalBytes(results[1]?.public),
        );
      }
      expect((await left.checkpoint()).stateHash).not.toBe(
        (await right.checkpoint()).stateHash,
      );
      expect(canonicalBytes(await left.snapshot(viewer))).toEqual(
        canonicalBytes(await right.snapshot(viewer)),
      );
    }),
    settings,
  );
});

function recycledEvents(state: DrawState): readonly [DrawEvent, DrawEvent] {
  const events = [state.discard, [...state.discard].reverse()].map((facts) =>
    toyDraw.decide(
      state,
      { type: 'draw' },
      { actor: state.players[0]! },
      facts,
    ),
  );
  const [left, right] = events;
  if (!left?.ok || !right?.ok) throw new Error('Unexpected invalid recycle');
  return [left.value, right.value];
}

test('R-05.8 recycled draws redact card and order, and a planted leak fails', async () => {
  await fc.assert(
    fc.property(actors, decks, (players, discard) => {
      const state = {
        ...toyDraw.create({ players }, discard),
        pile: [],
        discard,
      };
      const [left, right] = recycledEvents(state);
      expect(left).not.toEqual(right);
      for (const viewer of [spectator, ...players.slice(1).map(player)]) {
        expect(canonicalBytes(toyDraw.projectEvent(left, viewer))).toEqual(
          canonicalBytes(toyDraw.projectEvent(right, viewer)),
        );
        expect(
          canonicalBytes(
            toyDraw.project(toyDraw.reduce(state, left, 1), viewer),
          ),
        ).toEqual(
          canonicalBytes(
            toyDraw.project(toyDraw.reduce(state, right, 1), viewer),
          ),
        );
      }
      expect(
        toyDraw.project(toyDraw.reduce(state, left, 1), player(players[0]!))
          .hand,
      ).toEqual([discard[0]]);
    }),
    settings,
  );
  const leaked = fc.property(actors, decks, (players, discard) => {
    const [a, b] = recycledEvents({
      ...toyDraw.create({ players }, discard),
      pile: [],
      discard,
    });
    return canonicalBytes(a).toString() === canonicalBytes(b).toString();
  });
  await expect(fc.assert(leaked, settings)).rejects.toThrow('Property failed');
});

test('the shared secrecy check accepts the redacted game and catches a planted leak', () => {
  const players = roster(3);
  const deck = [...cardIds];
  const swapped = [deck[3]!, deck[1]!, deck[2]!, deck[0]!, ...deck.slice(4)];
  const trace = (initializationFacts: readonly number[]) => ({
    config: { players },
    initializationFacts,
    players,
    steps: players.map((actor, index) => ({
      actor,
      action: { type: 'draw' },
      facts: null,
      at: index + 1,
    })),
  });
  const unaware = [spectator, player(players[1]!), player(players[2]!)];
  const check = (game: typeof toyDraw, viewers = unaware) =>
    gameSecrecy(game, trace(deck), trace(swapped), viewers);
  check(toyDraw);
  expect(() => check(toyDraw, [player(players[0]!)])).toThrow('tell hidden');
  // The full pile count is public, its next card is not.
  const leaky: typeof toyDraw = {
    ...toyDraw,
    project: (state, viewer) => ({
      ...toyDraw.project(state, viewer),
      pileCount: state.pile[0] ?? 0,
    }),
  };
  expect(() => check(leaky)).toThrow('tell hidden');
  expect(() => gameSecrecy(toyDraw, trace(deck), trace(deck), unaware)).toThrow(
    'hide nothing',
  );
});
