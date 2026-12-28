import { deepStrictEqual, strictEqual } from 'node:assert';
import type { Viewer } from '@masa/game-sdk';
import { colorCards as game, cards } from './index';
import type { CardState, CardEvent } from './index';
export const ids = cards.map((c) => c.id);
export const names = ['A', 'B', 'C', 'D', 'E', 'F'];
export const player = (seat: number): Viewer => ({
  kind: 'player',
  playerId: names[seat]!,
});
export const spectator = { kind: 'spectator' } as const;
export function inventory(s: CardState) {
  const all = [...s.hands.flat(), ...s.stock, ...s.discard];
  strictEqual(all.length, 108);
  strictEqual(new Set(all).size, 108);
  strictEqual(
    all.every((i) => Number.isInteger(i) && i >= 0 && i < 108),
    true,
  );
  strictEqual(s.table.top, s.discard.at(-1));
  deepStrictEqual(
    s.table.sizes,
    s.hands.map((h) => h.length),
  );
}

export function apply(state: CardState, event: CardEvent) {
  const next = game.reduce(state, event, 0);
  inventory(next);
  for (const viewer of [...state.hands.map((_, i) => player(i)), spectator]) {
    const view = game.project(state, viewer);
    const delta = game.projectEvent(event, viewer);
    const seat =
      viewer.kind === 'player' ? names.indexOf(viewer.playerId) : null;
    deepStrictEqual(
      delta.drawn,
      seat !== null && seat === event.recipient ? event.drawn : [],
    );
    deepStrictEqual(Object.keys(delta).sort(), [
      'action',
      'actor',
      'drawn',
      'kind',
      'recipient',
      'table',
    ]);
    const projected = game.project(next, viewer);
    deepStrictEqual(projected, {
      kind: 'view',
      seat,
      hand: seat === null ? [] : next.hands[seat],
      table: next.table,
    });
    deepStrictEqual(game.reduceView(view, delta, 0), projected);
  }
  return next;
}

export function act(
  state: CardState,
  input: unknown,
  seat = state.table.turn,
  facts: unknown = null,
) {
  const context = { actor: names[seat]! };
  const check = game.validate(state, input, context);
  if (!check.ok) throw new Error(check.code);
  const event = game.decide(state, check.value, context, facts);
  if (!event.ok) throw new Error(event.code);
  return apply(state, event.value);
}
