import { cells, distance, finish, reach } from './board';
import { legalActions, pawnsAfter } from './game';
import type { Move, RaceAction, RaceView } from './game';

/**
 * How many of six rolls let some opponent hit `at` before this seat moves again, capped at six.
 * The next opponent surely has the die we leave. Later ones also get an unknown die, so each
 * value counts twice for them.
 */
function danger(
  pawns: readonly (readonly number[])[],
  opponents: readonly number[],
  table: number,
  at: number,
): number {
  let rolls = 0;
  opponents.forEach((seat, order) => {
    for (let die = 1; die <= 6; die++) {
      if (!pawns[seat]!.some((from) => reach(from, die).includes(at))) continue;
      rolls += order > 0 ? 2 : die === table ? 6 : 1;
    }
  });
  return Math.min(rolls, 6);
}

/**
 * Steps a pawn still costs. The exact landing at the end takes about as long from any of the last
 * five cells, so creeping closer there gains nothing. Both numbers come from simulation.
 */
function effort(at: number): number {
  return at === finish ? 0 : Math.max(distance[at]!, 5) + 2;
}

function score(view: RaceView, move: Move): number {
  const { players, status, turn } = view;
  const pawns = pawnsAfter(view, move);
  const table = move.die === view.rolled ? view.table : view.rolled!;
  const opponents = players
    .map((_, index) => (turn + index) % players.length)
    .filter((seat) => seat !== turn && status[seat] === 'playing');

  const progress = effort(move.from) - effort(move.to);
  let knocked = 0;
  for (const seat of opponents)
    pawns[seat]!.forEach((at) => (knocked += distance[at]!));
  for (const seat of opponents)
    view.pawns[seat]!.forEach((at) => (knocked -= distance[at]!));

  let risk = 0;
  for (const at of pawns[turn]!) {
    const { kind, base } = cells[at]!;
    if (kind === 'open')
      risk +=
        danger(pawns, opponents, table, at) * (distance[base]! - distance[at]!);
  }
  // A step lost by one opponent is worth less when there are more of them.
  return opponents.length * (6 * progress - risk) + 6 * knocked;
}

/**
 * Picks an action from the public view alone: no randomness, no memory, and no access to coming
 * dice. Null when it is not this player's turn.
 */
export function chooseAction(
  view: RaceView,
  playerId: string,
): RaceAction | null {
  if (view.players[view.turn] !== playerId) return null;
  let best: RaceAction | null = null;
  let bestScore = -Infinity;
  for (const action of legalActions(view)) {
    if (action.type !== 'move') return action;
    const value = score(view, action);
    if (value > bestScore) {
      best = action;
      bestScore = value;
    }
  }
  return best;
}
