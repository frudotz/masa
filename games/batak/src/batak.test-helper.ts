import { batak, needsShuffle } from './index';
import type { BatakAction, BatakState } from './index';
export const players = ['A', 'B', 'C', 'D'];
export const ids = Array.from({ length: 52 }, (_, i) => i);
export const player = (seat: number) =>
  ({ kind: 'player', playerId: players[seat]! }) as const;
export const spectator = { kind: 'spectator' } as const;
export const start = (first = 0) => batak.create({ players, first }, ids);
export const view = (s: BatakState, i = s.table.turn) =>
  batak.project(s, player(i));
export function event(
  s: BatakState,
  a: BatakAction,
  i = s.table.turn,
  order = ids,
) {
  const result = batak.decide(
    s,
    a,
    { actor: players[i]! },
    needsShuffle(a) ? order : null,
  );
  if (!result.ok) throw new Error(result.code);
  return result.value;
}
export function act(
  s: BatakState,
  a: BatakAction,
  i = s.table.turn,
  order = ids,
) {
  return batak.reduce(s, event(s, a, i, order), 0);
}
