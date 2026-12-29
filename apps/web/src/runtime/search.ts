/* A small opponent for checkers and chess, whose modules export no bot. It looks two plies ahead
   and breaks ties by chance. */

export interface SearchRules<View, Action> {
  readonly moves: (view: View) => readonly Action[];
  readonly after: (view: View, action: Action) => View;
  /** Good for seat 0 is positive. */
  readonly worth: (view: View) => number;
  readonly turn: (view: View) => number;
}

export function bestMove<View, Action>(
  { moves, after, worth, turn }: SearchRules<View, Action>,
  view: View,
  random: () => number,
): Action | null {
  const sign = turn(view) === 0 ? 1 : -1;
  let best: Action | null = null;
  let high = -Infinity;
  for (const action of moves(view)) {
    const next = after(view, action);
    const answers = moves(next);
    // The noise is drawn first, so that a move cut short stays at or below the best one.
    const noise = random() * 0.01;
    let value = answers.length === 0 ? sign * worth(next) : Infinity;
    for (const answer of answers) {
      value = Math.min(value, sign * worth(after(next, answer)));
      if (value + noise <= high) break;
    }
    value += noise;
    if (value > high) {
      high = value;
      best = action;
    }
  }
  return best;
}
