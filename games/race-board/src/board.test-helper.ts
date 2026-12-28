import { raceBoard } from './game';
import type { RaceAction, RaceFacts, RaceState } from './game';

export const names = ['ada', 'bora', 'cem', 'deniz'] as const;

/** Progress of the pawns per seat. */
export function position(
  pawns: readonly (readonly number[])[],
  rest: Partial<RaceState> = {},
): RaceState {
  const players = names.slice(0, pawns.length);
  return {
    kind: 'full',
    players,
    status: players.map(() => 'playing'),
    pawns,
    rolled: null,
    turn: 0,
    misses: 0,
    sixes: 0,
    round: 1,
    end: null,
    ...rest,
  };
}

export function act(
  state: RaceState,
  seat: number,
  action: RaceAction | object,
  facts: RaceFacts = null,
): RaceState {
  const context = { actor: state.players[seat]! };
  const checked = raceBoard.validate(state, action, context);
  if (!checked.ok) throw new Error(checked.code);
  const event = raceBoard.decide(state, checked.value, context, facts);
  if (!event.ok) throw new Error(event.code);
  return raceBoard.reduce(state, event.value, 0);
}

/** Rolls for the seat to move, one die after the other. */
export const roll = (state: RaceState, ...dice: number[]) =>
  dice.reduce(
    (next, die) => act(next, next.turn, { type: 'roll' }, die),
    state,
  );

export const move = (state: RaceState, from: number) =>
  act(state, state.turn, { type: 'move', from });

/** Seeded test randomness: an integer from 0 up to `sides`. */
export function generator(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) % sides;
  };
}
