import { checkers } from '@masa/game-checkers';
import { chess, legalActions } from '@masa/game-chess';
import type { ChessView } from '@masa/game-chess';
import { describe, expect, it } from 'vitest';
import { botMove } from './bots';
import type { View } from './rules';

const square = (name: string) =>
  (Number(name[1]) - 1) * 8 + 'abcdefgh'.indexOf(name[0]!);
function board(pieces: Record<string, string>) {
  const squares = Array<string>(64).fill('.');
  for (const [at, piece] of Object.entries(pieces)) squares[square(at)] = piece;
  return squares.join('');
}
const chessWith = (pieces: Record<string, string>): View =>
  ({
    ...chess.create({ players: ['a', 'b'] }, null),
    board: board(pieces),
    castling: 0,
  }) as unknown as View;
const checkersWith = (pieces: Record<string, string>): View =>
  ({
    ...checkers.create({ players: ['a', 'b'] }, null),
    board: board(pieces),
  }) as unknown as View;

/** The noise between equal moves is random, so one answer is not enough. */
const answers = (view: View) => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) seen.add(JSON.stringify(botMove(view, 0)));
  return [...seen].map((text) => JSON.parse(text) as Record<string, unknown>);
};

describe('the chess and checkers bots', () => {
  it('give mate in one', () => {
    const view = chessWith({
      g1: 'K',
      a1: 'R',
      g8: 'k',
      f7: 'p',
      g7: 'p',
      h7: 'p',
    });
    expect(answers(view)).toEqual([
      { type: 'move', from: square('a1'), to: square('a8') },
    ]);
  });

  it('take a free queen', () => {
    const view = chessWith({ e1: 'K', d2: 'R', d7: 'q', h8: 'k' });
    expect(answers(view)).toEqual([
      { type: 'move', from: square('d2'), to: square('d7') },
    ]);
  });

  it('do not leave the queen to be taken or walk into mate', () => {
    const view = chessWith({
      g1: 'K',
      f2: 'P',
      g2: 'P',
      h2: 'P',
      d1: 'Q',
      c8: 'r',
      e8: 'k',
      h5: 'n',
    });
    for (const move of answers(view)) {
      const next = chess.reduceView(
        view as ChessView,
        { seat: 0, action: move as never },
        0,
      );
      for (const action of legalActions(next)) {
        const after = chess.reduceView(next, { seat: 1, action }, 0);
        expect(after.board).toContain('Q');
        expect(after.end?.reason).not.toBe('checkmate');
      }
    }
  });

  it('do not step a man where it is simply taken', () => {
    // a3 to b3 is safe; a3 to a4 walks into the man on a5.
    const view = checkersWith({ a3: 'w', h2: 'w', a5: 'b', h7: 'b' });
    for (const move of answers(view))
      expect(move['path']).not.toEqual([square('a3'), square('a4')]);
  });
});
