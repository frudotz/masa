import type { CheckersState } from './game';
import { positionKey } from './game';
import type { Seat } from './moves';

export const players = ['white', 'black'] as const;

export function square(name: string): number {
  return (Number(name[1]) - 1) * 8 + 'abcdefgh'.indexOf(name[0]!);
}

export const path = (names: string) => names.split(' ').map(square);

/** Keys are piece letters, values are space-separated squares. */
export function board(pieces: Partial<Record<'w' | 'b' | 'W' | 'B', string>>) {
  const squares = Array<string>(64).fill('.');
  for (const [piece, names] of Object.entries(pieces))
    for (const at of path(names)) squares[at] = piece;
  return squares.join('');
}

export function position(pieces: string, turn: Seat = 0): CheckersState {
  return {
    kind: 'full',
    players,
    board: pieces,
    turn,
    history: [positionKey(pieces, turn)],
    offer: -1,
    end: null,
  };
}
