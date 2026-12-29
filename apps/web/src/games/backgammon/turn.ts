import { nextSteps, playSteps } from '@masa/game-backgammon';
import type { Dice, Position, Seat, Step } from '@masa/game-backgammon';

export interface Route {
  readonly to: Step['to'];
  /** One step for each die that it takes. */
  readonly steps: readonly Step[];
  /** Points where it hits a checker. */
  readonly hits: readonly number[];
}

export const diceOf = ([a, b]: Dice): number[] =>
  a === b ? [a, a, a, a] : [a, b];

/** The dice that are left after `steps`. */
export function diceLeft(dice: Dice, steps: readonly Step[]): number[] {
  const left = diceOf(dice);
  for (const { die } of steps) left.splice(left.indexOf(die), 1);
  return left;
}

/**
 * Where the checker on `from` can go now, with one die or with several in a row. When several ways
 * lead to a point, it takes the fewest dice, then the way that hits nobody on the road (who wants
 * to hit goes there first), then the lower dice.
 */
export function routesFrom(
  position: Position,
  seat: Seat,
  dice: Dice,
  played: readonly Step[],
  from: Step['from'],
): Route[] {
  const best = new Map<Step['to'], Route>();
  const cost = ({ steps, hits, to }: Route) =>
    steps.length * 1000 +
    hits.filter((point) => point !== to).length * 100 +
    steps.reduce((sum, { die }) => sum + die, 0);
  function go(way: Route): void {
    const all = [...played, ...way.steps];
    const now = playSteps(position, seat, dice, all)!;
    for (const step of nextSteps(position, seat, dice, all)) {
      if (step.from !== way.to) continue;
      const { to } = step;
      const hit =
        to !== 'off' && now.board[to - 1] === (seat === 0 ? -1 : 1) ? [to] : [];
      const next = {
        to,
        steps: [...way.steps, step],
        hits: [...way.hits, ...hit],
      };
      const known = best.get(to);
      if (!known || cost(next) < cost(known)) best.set(to, next);
      if (to !== 'off') go(next);
    }
  }
  // The bar is only ever left, so it stands in as the first stop.
  go({ to: from as Step['to'], steps: [], hits: [] });
  return [...best.values()];
}
