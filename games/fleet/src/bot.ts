import {
  isFree,
  isLegalLayout,
  neighbours,
  placements,
  vessels,
  water,
} from './grid';
import type { Layout, Placement } from './grid';
import { answerFrom, duty, matchOf, targets } from './game';
import type { FleetAction, FleetView } from './game';
import type { Match } from './verdict';

/**
 * A legal layout from supplied randomness: `random(sides)` gives an integer from 0 up to `sides`.
 * Real matches need a cryptographic source, because the rival must not be able to repeat the draw.
 */
export function placeFleet(random: (sides: number) => number): Layout {
  // Large vessels first. If one no longer fits, start again.
  for (let attempt = 0; attempt < 1000; attempt++) {
    const taken = new Set<number>();
    const layout: Placement[] = [];
    for (const places of placements) {
      const free = places.filter(({ cells }) => isFree(cells, taken));
      if (free.length === 0) break;
      const { placement, cells } = free[random(free.length)]!;
      layout.push(placement);
      cells.forEach((cell) => taken.add(cell));
    }
    if (layout.length === vessels.length && isLegalLayout(layout))
      return layout;
  }
  throw new Error('The supplied randomness never gives a legal layout');
}

/** The connected hits around a cell. Vessels never touch, so this is one vessel. */
function cluster(hits: ReadonlySet<number>, from: number): Set<number> {
  const found = new Set([from]);
  for (const cell of found)
    for (const next of neighbours[cell]!) if (hits.has(next)) found.add(next);
  return found;
}

/**
 * The next shot of a seat. It reads only that seat's shots and the answers to them, which everybody
 * can see. It counts the places the remaining vessels can still have, and prefers cells that
 * continue a vessel already hit. Equal cells: the first one.
 */
export function chooseShot(match: Match, seat: number): number | null {
  const open = targets(match, seat);
  const shots = match.shots[seat]!;
  const hits = new Set(
    shots.flatMap(({ cell, claim }) =>
      claim === 'hit' || claim === 'sunk' ? cell : [],
    ),
  );
  const wounded = new Set(hits);
  const left = new Set(vessels.keys());
  for (const { cell, claim } of shots) {
    if (claim !== 'sunk') continue;
    const cells = cluster(hits, cell);
    cells.forEach((item) => wounded.delete(item));
    const key = [...cells].sort((a, b) => a - b).join();
    // Two vessels have the same length: cross off only one of them.
    const found = [...left].find((vessel) =>
      placements[vessel]!.some((item) => item.key === key),
    );
    if (found !== undefined) left.delete(found);
  }

  const possible = new Set([...open, ...wounded]);
  const score = new Map<number, number>();
  for (const vessel of left)
    for (const { cells } of placements[vessel]!) {
      if (!cells.every((cell) => possible.has(cell))) continue;
      // A hit right beside the vessel would belong to it.
      if (
        cells.some((cell) =>
          neighbours[cell]!.some(
            (next) => hits.has(next) && !cells.includes(next),
          ),
        )
      )
        continue;
      const joined = cells.filter((cell) => wounded.has(cell)).length;
      if (wounded.size > 0 && joined === 0) continue;
      for (const cell of cells)
        if (!wounded.has(cell))
          score.set(cell, (score.get(cell) ?? 0) + 10 ** joined);
    }

  // False answers can rule out every place. Then any cell is as good as another.
  let best = open[0] ?? null;
  for (const cell of water)
    if ((score.get(cell) ?? 0) > (score.get(best!) ?? 0)) best = cell;
  return best;
}

/**
 * What a bot does next, except for placing its fleet, which needs randomness and a hash. Its answers
 * and its opening come from its own secret in the view. Null when it has nothing to do.
 */
export function chooseAction(
  view: FleetView,
  playerId: string,
): FleetAction | null {
  const seat = view.players.indexOf(playerId);
  const match = matchOf(view);
  const { phase, seats } = duty(match);
  if (!seats.includes(seat)) return null;
  if (phase === 'fire') {
    const cell = chooseShot(match, seat);
    return cell === null ? null : { type: 'fire', cell };
  }
  if (!view.own || view.seat !== seat) return null;
  if (phase === 'answer')
    return { type: 'answer', claim: answerFrom(match, view.own.layout)! };
  return phase === 'opening' ? { type: 'reveal', ...view.own } : null;
}
