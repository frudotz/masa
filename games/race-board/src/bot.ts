import { corners, cornerOf, trackIndex, trackLength } from './board';
import { legalActions, moveTo, optionsOf, pawnsAfter } from './game';
import type { Move, RaceAction, RaceView } from './game';

/**
 * Value of a pawn, in fortieths of a step so that nothing is rounded. Leaving the yard counts as
 * 20 steps, because it takes a 6. Later steps count more, so the bot runs its front pawn home
 * instead of walking all pawns round together. Both numbers come from simulation.
 */
const worth = (progress: number) =>
  progress === 0 ? 0 : 40 * (20 + progress) + progress * progress;
const total = (pawns: readonly number[]) =>
  pawns.reduce((sum, at) => sum + worth(at), 0);

/** How many single rolls of the rivals would hit a pawn on this track cell. */
function danger(
  view: RaceView,
  pawns: readonly (readonly number[])[],
  turn: number,
  cell: number,
): number {
  const blocks = optionsOf(view).block === 'yes';
  let rolls = 0;
  pawns.forEach((group, seat) => {
    if (seat === turn) return;
    const corner = cornerOf(seat, pawns.length);
    if (
      group.includes(0) &&
      corners[corner]!.start === cell &&
      (!blocks || moveTo({ ...view, pawns, turn: seat }, 0, 6) !== null)
    )
      rolls++;
    for (const at of new Set(group)) {
      if (at === 0) continue;
      for (let die = 1; die <= 6; die++)
        if (
          trackIndex(corner, at + die) === cell &&
          (!blocks || moveTo({ ...view, pawns, turn: seat }, at, die) !== null)
        )
          rolls++;
    }
  });
  return Math.min(rolls, 6);
}

function score(view: RaceView, move: Move): number {
  const { turn } = view;
  const pawns = pawnsAfter(view, move);
  const corner = cornerOf(turn, pawns.length);
  let value = 12 * total(pawns[turn]!);
  for (const at of pawns[turn]!)
    if (at > 0 && at <= trackLength)
      value -= danger(view, pawns, turn, trackIndex(corner, at)!) * worth(at);
  pawns.forEach((group, seat) => {
    if (seat !== turn) value -= 24 * total(group);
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
