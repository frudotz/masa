import { createHash } from 'node:crypto';
import { Authority } from '@masa/game-engine';
import type { ActionRequest, Head, Sha256 } from '@masa/game-engine';
import type { Viewer } from '@masa/game-sdk';
import { cardIds, toyDraw } from './toy-draw';
import { toyRace } from './toy-race';

export const sha256: Sha256 = async (bytes) =>
  createHash('sha256').update(bytes).digest();
export const settings = { numRuns: 1_000, seed: 50900 };
export const spectator = { kind: 'spectator' } as const;
export const player = (playerId: string): Viewer => ({
  kind: 'player',
  playerId,
});
export const roster = (size: number) =>
  Array.from({ length: size }, (_, index) => 'seat-' + index);

export const request = (
  head: Head,
  actionId: number,
  action: unknown,
): ActionRequest => ({
  ...head,
  actionId,
  action,
  expectedRevision: head.revision,
});

export const newRace = (players = roster(2)) =>
  Authority.create(toyRace, sha256, {
    matchId: 'race',
    players,
    epoch: 1,
    at: 0,
    config: { players },
    facts: null,
  });

export const newDraw = (players = roster(2), deck = cardIds) =>
  Authority.create(toyDraw, sha256, {
    matchId: 'draw',
    players,
    epoch: 1,
    at: 0,
    config: { players },
    facts: deck,
  });

export async function drawTrace(
  players: readonly string[],
  deck: readonly number[],
  preferences: readonly number[],
) {
  const engine = await newDraw([...players], deck);
  const initial = await engine.checkpoint();
  const entries = [];
  let state = initial.state;
  for (const preference of preferences) {
    if (state.winner) break;
    const actor = state.players[state.turn]!;
    const hand = state.hands[state.turn]!;
    const canDraw =
      hand.length < 3 && state.pile.length + state.discard.length > 0;
    const action =
      canDraw && (hand.length === 0 || preference % 3 !== 0)
        ? { type: 'draw' }
        : { type: 'play', card: hand[preference % hand.length] };
    const facts =
      action.type === 'draw' && state.pile.length === 0
        ? [...state.discard].reverse()
        : null;
    const id = engine.position.revision + 1;
    const next = await engine.prepare(
      actor,
      request(engine.position, id, action),
      () => ({ at: id, facts }),
    );
    if (!next.ok || next.value.duplicate)
      throw new Error('Unexpected rejected fixture step');
    await engine.applyCertified(next.value.entry);
    state = toyDraw.reduce(state, next.value.entry.event, id);
    entries.push(next.value.entry);
  }
  return { engine, initial, entries };
}
