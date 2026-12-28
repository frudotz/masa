import { cells, finish } from './board';
import { firstTableDie, raceBoard } from './game';
import type { RaceAction, RaceFacts, RaceState } from './game';

export const names = ['ada', 'bora', 'cem', 'deniz'] as const;

export function cell(name: string): number {
  const id = cells.findIndex((item) => item.name === name);
  if (id < 0) throw new Error(`No cell ${name}`);
  return id;
}

/** One string of cell names per seat, for example `'S S J1'`. */
export function position(
  pawns: readonly string[],
  rest: Partial<RaceState> = {},
): RaceState {
  const players = names.slice(0, pawns.length);
  return {
    kind: 'full',
    players,
    status: players.map(() => 'playing'),
    pawns: pawns.map((seat) =>
      seat
        .split(' ')
        .map(cell)
        .sort((a, b) => a - b),
    ),
    hits: players.map(() => 0),
    table: firstTableDie,
    rolled: null,
    turn: 0,
    round: 1,
    end: null,
    ...rest,
  };
}

/** The pawns of a seat as cell names, in alphabetical order. */
export const seen = (state: RaceState, seat: number) =>
  state.pawns[seat]!.map((at) => cells[at]!.name)
    .sort()
    .join(' ');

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

export const roll = (state: RaceState, die: number) =>
  act(state, state.turn, { type: 'roll' }, die);

export const move = (state: RaceState, from: string, to: string, die: number) =>
  act(state, state.turn, {
    type: 'move',
    from: cell(from),
    to: cell(to),
    die,
  });

export const allHome = Array(3).fill(cells[finish]!.name).join(' ');

/** Seeded test randomness: an integer from 0 up to `sides`. */
export function generator(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return (state >>> 8) % sides;
  };
}
