import { corners, cornerOf, trackIndex, trackLength } from './board';
import { legalActions, pawnsAfter } from './game';
import type { Move, RaceAction, RaceView } from './game';

/** Steps that a pawn on the track is worth on top of its progress: leaving the yard takes a 6. */
const outOfYard = 10;

const worth = (progress: number) => (progress === 0 ? 0 : progress + outOfYard);
const total = (pawns: readonly number[]) =>
  pawns.reduce((sum, at) => sum + worth(at), 0);

/** How many single rolls of the rivals would hit a pawn on this track cell. */
function danger(
  pawns: readonly (readonly number[])[],
  turn: number,
  cell: number,
): number {
  let rolls = 0;
  pawns.forEach((group, seat) => {
    if (seat === turn) return;
    const corner = cornerOf(seat, pawns.length);
    if (group.includes(0) && corners[corner]!.start === cell) rolls++;
    for (const at of new Set(group)) {
      if (at === 0) continue;
      for (let die = 1; die <= 6; die++)
        if (trackIndex(corner, at + die) === cell) rolls++;
    }
  });
  return Math.min(rolls, 6);
}

function score(view: RaceView, move: Move): number {
  const { turn } = view;
  const pawns = pawnsAfter(view, move);
  const corner = cornerOf(turn, pawns.length);
  let value = 6 * total(pawns[turn]!);
  for (const at of pawns[turn]!)
    if (at > 0 && at <= trackLength)
      value -= danger(pawns, turn, trackIndex(corner, at)!) * worth(at);
  pawns.forEach((group, seat) => {
    if (seat !== turn) value -= 6 * total(group);
  });
  return value;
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
