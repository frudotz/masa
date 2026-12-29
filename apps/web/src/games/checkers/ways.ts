import type { Path } from '@masa/game-checkers';

/** The piece a leg jumps over: the only one standing between its ends. */
export function jumped(board: string, from: number, to: number): number | null {
  const step = (from >> 3 === to >> 3 ? 1 : 8) * Math.sign(to - from);
  for (let at = from + step; at !== to; at += step)
    if (board[at] !== '.') return at;
  return null;
}

export const legsOf = (path: Path) =>
  path.slice(1).map((to, i) => [path[i]!, to] as const);

export const takenBy = (board: string, path: Path): number[] =>
  legsOf(path).flatMap(([from, to]) => jumped(board, from, to) ?? []);

/** Chains with the same outcome leave the same board behind. */
const outcome = (board: string, path: Path): string =>
  `${path.at(-1)}:${takenBy(board, path).sort((a, b) => a - b)}`;

/** The chains that still differ, after the squares already pressed. */
export function chains(
  board: string,
  paths: readonly Path[],
  trail: readonly number[],
): Path[] {
  const seen = new Set<string>();
  return paths.filter((path) => {
    if (!trail.every((square, i) => path[i] === square)) return false;
    const key = outcome(board, path);
    return !seen.has(key) && !!seen.add(key);
  });
}

export interface Offer {
  readonly square: number;
  /** The move a press completes, or null when the next landing has to be chosen too. */
  readonly path: Path | null;
}

/**
 * The squares to offer: where the chains end, or, when two that end together take
 * different pieces, the next landing.
 */
export function offers(
  board: string,
  paths: readonly Path[],
  trail: readonly number[],
): Offer[] {
  const left = chains(board, paths, trail);
  const together = new Set(left.map((path) => path.at(-1))).size < left.length;
  const at = (path: Path) => (together ? path[trail.length]! : path.at(-1)!);
  return [...new Set(left.map(at))].map((square) => {
    const here = left.filter((path) => at(path) === square);
    return { square, path: here.length === 1 ? here[0]! : null };
  });
}
