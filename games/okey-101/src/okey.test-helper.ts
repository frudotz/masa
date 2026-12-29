import { deepStrictEqual, strictEqual } from 'node:assert';
import type { Viewer } from '@masa/game-sdk';
import {
  okey101 as game,
  needsShuffle,
  tiles,
  validMeld,
  okeyFace,
} from './index';
import type { Okey101State as State, Mode, Row } from './index';
export const names = ['A', 'B', 'C', 'D'];
export const player = (seat: number): Viewer => ({
  kind: 'player',
  playerId: names[seat]!,
});
export const spectator = { kind: 'spectator' } as const;
export const viewers = [...names.map((_, i) => player(i)), spectator];
export function inventory({ table, hands, stock }: State) {
  deepStrictEqual(
    [
      ...hands.flat(),
      ...stock,
      table.indicator,
      ...table.discards.flat(),
      ...table.rows.flatMap((r) => r.tiles),
    ].sort((a, b) => a - b),
    tiles,
  );
  strictEqual(table.stock, stock.length);
  deepStrictEqual(
    table.sizes,
    hands.map((h) => h.length),
  );
  for (const r of table.rows)
    strictEqual(validMeld(r, okeyFace(table.indicator)), true);
}
export function act(
  state: State,
  input: unknown,
  seat = state.table.turn,
  order: readonly number[] = tiles,
) {
  const ctx = { actor: names[seat]! };
  const check = game.validate(state, input, ctx);
  if (!check.ok) throw new Error(check.code);
  const event = game.decide(
    state,
    check.value,
    ctx,
    needsShuffle(check.value) ? order : null,
  );
  if (!event.ok) throw new Error(event.code);
  const next = game.reduce(state, event.value, 0);
  inventory(next);
  for (const viewer of viewers) {
    const view = game.project(state, viewer);
    const delta = game.projectEvent(event.value, viewer);
    deepStrictEqual(
      game.reduceView(view, delta, 0),
      game.project(next, viewer),
    );
    if (view.seat === null || (!event.value.deal && view.seat !== seat))
      strictEqual(delta.hand, null);
  }
  return next;
}
export const wild = 47;
export const meld = (tiles: number[], faces = tiles.map((t) => t % 52)) => ({
  tiles,
  faces,
});
export const row = (tiles: number[], faces?: number[]): Row => ({
  ...meld(tiles, faces),
  owner: 1,
});
export function position(
  hand: number[],
  mode: Mode | null = null,
  rows: Row[] = [],
  top?: number,
) {
  const discards = [[], [], [], top === undefined ? [] : [top]];
  const used = new Set([
    ...hand,
    ...rows.flatMap((r) => r.tiles),
    46,
    ...discards.flat(),
  ]);
  const stock = tiles.filter((t) => !used.has(t));
  const hands = [hand, stock.splice(-21), stock.splice(-21), stock.splice(-21)];
  const base = game.create({ players: names }, tiles);
  const state: State = {
    kind: 'full',
    hands,
    stock,
    table: {
      ...base.table,
      turns: 5,
      mustDiscard: false,
      indicator: 46,
      rows,
      modes: [mode, null, null, null],
      sizes: hands.map((h) => h.length),
      stock: stock.length,
      discards,
      phase: top === undefined ? 'discard' : 'draw',
    },
  };
  inventory(state);
  return state;
}
