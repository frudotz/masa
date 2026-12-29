import { deepStrictEqual, strictEqual } from 'node:assert';
import type { Viewer } from '@masa/game-sdk';
import { faceOf, needsShuffle, okey as game, tiles } from './index';
import type { Colour, OkeyState } from './index';

export const names = ['A', 'B', 'C', 'D'];
export const player = (seat: number): Viewer => ({
  kind: 'player',
  playerId: names[seat]!,
});
export const spectator = { kind: 'spectator' } as const;
const viewers = [...names.map((_, seat) => player(seat)), spectator];

/** `id('red', 5)` and its twin `id('red', 5, 1)`. */
export const id = (colour: Colour, number: number, copy = 0) =>
  faceOf(colour, number) + 52 * copy;
export const run = (colour: Colour, from: number, to: number, copy = 0) =>
  Array.from({ length: to - from + 1 }, (_, i) => id(colour, from + i, copy));

export function inventory({ table, hands, stock }: OkeyState) {
  const all = [
    ...hands.flat(),
    ...stock,
    ...table.discards.flat(),
    table.indicator,
  ];
  deepStrictEqual(
    all.sort((a, b) => a - b),
    tiles,
  );
  strictEqual(table.stock, stock.length);
  deepStrictEqual(
    table.sizes,
    hands.map((hand) => hand.length),
  );
}

/** A hand-made position: seat 0 to play, the other tiles fill the pile. */
export function position({
  hands,
  indicator = id('black', 8),
  discards = [[], [], [], []],
  stock,
  turn = 0,
  phase = 'discard',
  turns = 10,
}: {
  hands: number[][];
  indicator?: number;
  discards?: number[][];
  stock?: number;
  turn?: number;
  phase?: 'draw' | 'discard';
  turns?: number;
}): OkeyState {
  const used = new Set([...hands.flat(), ...discards.flat(), indicator]);
  const rest = tiles.filter((tile) => !used.has(tile));
  const all = [...hands];
  while (all.length < 4) all.push(rest.splice(-14));
  // Tiles that do not fit the wanted pile rest under seat 2's discards.
  const spare = stock === undefined ? [] : rest.splice(stock);
  const piles = discards.map((pile, seat) =>
    seat === 2 ? [...spare, ...pile] : pile,
  );
  const base = game.create({ players: names }, tiles);
  const state: OkeyState = {
    kind: 'full',
    hands: all.map((hand) => [...hand].sort((a, b) => a - b)),
    stock: rest,
    table: {
      ...base.table,
      phase,
      turn,
      turns,
      indicator,
      stock: rest.length,
      sizes: all.map((hand) => hand.length),
      discards: piles,
    },
  };
  inventory(state);
  return state;
}

/** Applies a legal action and checks conservation and every projection. */
export function act(
  state: OkeyState,
  input: unknown,
  seat = state.table.turn,
  order: readonly number[] = tiles,
): OkeyState {
  const context = { actor: names[seat]! };
  const checked = game.validate(state, input, context);
  if (!checked.ok) throw new Error(checked.code);
  const event = game.decide(
    state,
    checked.value,
    context,
    needsShuffle(checked.value) ? order : null,
  );
  if (!event.ok) throw new Error(event.code);
  const next = game.reduce(state, event.value, 0);
  inventory(next);
  for (const viewer of viewers) {
    const view = game.project(state, viewer);
    const projected = game.projectEvent(event.value, viewer);
    deepStrictEqual(
      game.reduceView(view, projected, 0),
      game.project(next, viewer),
    );
    // A drawn tile reaches its owner alone; a taken one was face up.
    const own: boolean = view.seat === event.value.actor;
    const faceUp: boolean = event.value.action.type === 'take';
    strictEqual(projected.drawn, own || faceUp ? event.value.drawn : null);
  }
  return next;
}
