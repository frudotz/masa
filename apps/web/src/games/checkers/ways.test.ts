import { checkers, legalActions } from '@masa/game-checkers';
import type { CheckersView, Path } from '@masa/game-checkers';
import { describe, expect, it } from 'vitest';
import { offers, takenBy } from './ways';

const square = (name: string) =>
  (Number(name[1]) - 1) * 8 + 'abcdefgh'.indexOf(name[0]!);

function withPieces(pieces: Record<string, string>): CheckersView {
  const board = Array<string>(64).fill('.');
  for (const [at, piece] of Object.entries(pieces)) board[square(at)] = piece;
  return {
    ...checkers.create({ players: ['a', 'b'] }, null),
    board: board.join(''),
  } as unknown as CheckersView;
}

/** White's king reaches a2 past h4, c5 and a3, or past h4, e7 and a3. */
const fork = { h2: 'W', a3: 'b', h4: 'b', c5: 'b', e7: 'b', h8: 'b' };

const pathsOf = (view: CheckersView): Path[] =>
  legalActions(view).flatMap((action) =>
    action.type === 'move' ? [action.path] : [],
  );

/** Every move that pressing the offered squares can end in. */
function reachable(
  board: string,
  paths: readonly Path[],
  trail: number[],
): Path[] {
  return offers(board, paths, trail).flatMap(({ square: at, path }) =>
    path ? [path] : reachable(board, paths, [...trail, at]),
  );
}

describe('choosing among equal capture chains', () => {
  const takenFrom = (board: string, path: Path) =>
    takenBy(board, path)
      .sort((a, b) => a - b)
      .join();

  it('can reach every outcome the rules allow', () => {
    const view = withPieces(fork);
    const paths = pathsOf(view);
    const outcome = (path: Path) =>
      `${path.at(-1)} ${takenFrom(view.board, path)}`;
    // Two of the chains end on the same square and take different pieces.
    expect(new Set(paths.map(outcome)).size).toBeGreaterThan(
      new Set(paths.map((path) => path.at(-1))).size,
    );
    const offered = reachable(view.board, paths, [square('h2')]);
    expect(new Set(offered.map(outcome))).toEqual(new Set(paths.map(outcome)));
  });

  it('offers the last squares when each names one set of pieces', () => {
    const view = withPieces({ d2: 'w', d3: 'b', c4: 'b', h8: 'b' });
    const paths = pathsOf(view);
    expect(offers(view.board, paths, [square('d2')])).toEqual([
      { square: square('b4'), path: paths[0] },
    ]);
  });
});
