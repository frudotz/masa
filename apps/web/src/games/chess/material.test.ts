import { startPosition } from '@masa/game-chess';
import { describe, expect, it } from 'vitest';
import { lost, takes } from './material';

const square = (name: string) =>
  (Number(name[1]) - 1) * 8 + 'abcdefgh'.indexOf(name[0]!);
const put = (board: string, changes: Record<string, string>) => {
  const squares = board.split('');
  for (const [name, piece] of Object.entries(changes))
    squares[square(name)] = piece;
  return squares.join('');
};

describe('what has been taken', () => {
  it('lists the pieces missing from the board, cheapest first', () => {
    const board = put(startPosition.board, { d1: '.', b1: '.', a2: '.' });
    expect(lost(board, 0)).toEqual(['P', 'N', 'Q']);
    expect(lost(board, 1)).toEqual([]);
  });

  it('does not count a promoted pawn as taken', () => {
    // White's a-pawn became a second queen and Black's a knight.
    const board = put(startPosition.board, {
      a2: '.',
      d4: 'Q',
      h7: '.',
      d5: 'n',
    });
    expect(lost(board, 0)).toEqual([]);
    expect(lost(board, 1)).toEqual([]);
  });

  it('calls a move to the en passant square a capture for a pawn only', () => {
    const board = put(startPosition.board, {
      e2: '.',
      e5: 'P',
      d7: '.',
      d5: 'p',
      f3: 'N',
      g1: '.',
    });
    expect(takes(board, square('d6'), square('e5'), square('d6'))).toBe(true);
    expect(takes(board, square('d6'), square('f3'), square('d6'))).toBe(false);
    expect(takes(board, -1, square('f3'), square('e5'))).toBe(true);
    expect(takes(board, -1, square('f3'), square('d4'))).toBe(false);
  });
});
