import { deepStrictEqual, strictEqual } from 'node:assert';
import type { Viewer } from '@masa/game-sdk';
import {
  faceOf,
  faceUpPiles,
  needsShuffle,
  pisti as game,
  sideOf,
} from './index';
import type { PistiState, Suit } from './index';

export const names = ['A', 'B', 'C', 'D'];
export const player = (seat: number): Viewer => ({
  kind: 'player',
  playerId: names[seat]!,
});
export const spectator = { kind: 'spectator' } as const;
const viewers = [...names.map((_, seat) => player(seat)), spectator];

/** `id('clubs', 2)` is the two of clubs. */
export const id = (suit: Suit, rank: number) => faceOf(suit, rank);
export const ids: readonly number[] = Array.from({ length: 52 }, (_, i) => i);

export function inventory(state: PistiState) {
  const all = [
    ...state.hands.flat(),
    ...state.stock,
    ...state.pile,
    ...state.captured.flat(),
    ...state.left,
  ];
  deepStrictEqual(
    [...all].sort((a, b) => a - b),
    ids,
  );
  strictEqual(state.table.stock, state.stock.length);
  strictEqual(state.table.pileSize, state.pile.length);
  strictEqual(state.table.pileTop, state.pile.at(-1) ?? null);
  deepStrictEqual(
    state.table.sizes,
    state.hands.map((hand) => hand.length),
  );
  deepStrictEqual(
    state.table.capturedCounts,
    state.captured.map((pile) => pile.length),
  );
}

/** A hand-made position: seat 0 to play unless `turn` says otherwise. */
export function position({
  hands,
  pile = [],
  stock: stockPrefix = [],
  captured,
  centreHidden = [],
  faceUp = [],
  turn = 0,
  first = 0,
  pistiCards = [[], []],
  lastCaptor = null,
  scores,
  hand = 1,
  target,
  phase = 'playing',
}: {
  hands: number[][];
  pile?: number[];
  stock?: number[];
  /** By side. */
  captured?: number[][];
  centreHidden?: number[];
  faceUp?: number[];
  turn?: number;
  first?: number;
  pistiCards?: number[][];
  lastCaptor?: number | null;
  scores?: number[];
  hand?: number;
  target?: number;
  phase?: 'playing' | 'over';
}): PistiState {
  const count = hands.length;
  const players = names.slice(0, count);
  const used = new Set([
    ...hands.flat(),
    ...pile,
    ...stockPrefix,
    ...(captured?.flat() ?? []),
  ]);
  const rest = ids.filter((card) => !used.has(card));
  const stock = [...stockPrefix, ...rest];
  const capturedPiles = [0, 1].map((side) => [...(captured?.[side] ?? [])]);
  const base = game.create(
    { players, ...(target !== undefined ? { target } : {}) },
    ids,
  );
  const state: PistiState = {
    kind: 'full',
    hands: hands.map((handCards) => [...handCards]),
    stock,
    pile: [...pile],
    centreHidden: [...centreHidden],
    captured: capturedPiles,
    left: [],
    firstCaptor: null,
    revealedCentre: [],
    table: {
      ...base.table,
      hand,
      first,
      phase,
      turn,
      scores: scores ?? [0, 0],
      sizes: hands.map((handCards) => handCards.length),
      stock: stock.length,
      pileTop: pile.at(-1) ?? null,
      pileSize: pile.length,
      capturedCounts: capturedPiles.map((pileCards) => pileCards.length),
      pistiCards,
      lastCaptor,
      faceUp: [...faceUp],
      result: null,
      end: null,
    },
  };
  inventory(state);
  return state;
}

/** Applies a legal action and checks conservation and every projection. */
export function act(
  state: PistiState,
  input: unknown,
  seat = state.table.turn,
  order: readonly number[] = ids,
): PistiState {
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
    const own: boolean =
      view.seat !== null && sideOf(view.seat) === sideOf(event.value.actor);
    deepStrictEqual(projected.captured, own ? event.value.captured : []);
    deepStrictEqual(projected.revealed, own ? event.value.revealed : []);
    if (projected.hand !== null && view.seat !== null)
      deepStrictEqual(projected.hand, next.hands[view.seat]);
    if (projected.hand !== null && view.seat === null)
      deepStrictEqual(projected.hand, []);
  }
  return next;
}

/** What everybody can work out from the open cards has to be what lies there. */
export function checkFaceUp(state: PistiState) {
  const { table, pile, captured } = state;
  const open = faceUpPiles(table);
  const seen = (cards: readonly number[]) =>
    cards.filter((card) => table.faceUp.includes(card));
  deepStrictEqual(open.pile, seen(state.left.length ? state.left : pile));
  deepStrictEqual(open.captured, captured.map(seen));
  strictEqual(open.centre, state.firstCaptor);
}
