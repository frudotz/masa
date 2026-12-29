import { checkerCount, distance, legalTurns, other } from './moves';
import type { Position, Seat } from './moves';
import type { BackgammonAction, BackgammonView } from './game';

function rearmost({ board, bar }: Position, seat: Seat): number {
  if (bar[seat]) return 25;
  const index =
    seat === 0
      ? board.findLastIndex((count) => count > 0)
      : board.findIndex((count) => count < 0);
  return index === -1 ? 0 : distance(seat, index + 1);
}

/** Count distinct faces that hit this blot directly. A rival on the bar must enter first. */
function shots(position: Position, seat: Seat, point: number): number {
  const rival = other(seat);
  if (position.bar[rival]) return distance(seat, point) <= 6 ? 1 : 0;
  const forward = seat === 0 ? 1 : -1;
  let count = 0;
  for (let die = 1; die <= 6; die++) {
    const from = point - forward * die;
    if (from >= 1 && from <= 24 && position.board[from - 1]! * forward < 0)
      count++;
  }
  return count;
}

function strength(position: Position, seat: Seat, contact: boolean): number {
  const own = seat === 0 ? 1 : -1;
  let value = 5 * position.off[seat] - 29 * position.bar[seat];
  let prime = 0;
  for (let pip = 1; pip <= 24; pip++) {
    const point = distance(seat, pip);
    const count = position.board[point - 1]! * own;
    if (count > 0) {
      value -= pip * count;
      if (contact && count === 1)
        value -= shots(position, seat, point) * (6 + (25 - pip) / 2);
    }
    if (!contact) continue;
    if (count >= 2) {
      prime++;
      if (pip <= 12) value += (pip >= 4 && pip <= 7 ? 10 : 5) + prime * 3;
      if (pip >= 19) value += 6;
    } else prime = 0;
  }
  return value;
}

function score(position: Position, seat: Seat): number {
  if (position.off[seat] === checkerCount) return Infinity;
  const rival = other(seat);
  const contact = rearmost(position, seat) + rearmost(position, rival) >= 25;
  return strength(position, seat, contact) - strength(position, rival, contact);
}

/** One deterministic level, using the public position and the current roll. */
export function chooseAction(
  view: BackgammonView,
  playerId: string,
): BackgammonAction | null {
  if (view.end || view.players[view.turn] !== playerId) return null;
  if (!view.rolled) return { type: 'roll' };
  let best: BackgammonAction | null = null;
  let bestValue = -Infinity;
  for (const { action, position } of legalTurns(view, view.turn, view.rolled)) {
    const value = score(position, view.turn);
    if (value > bestValue) {
      best = action;
      bestValue = value;
    }
  }
  return best;
}
