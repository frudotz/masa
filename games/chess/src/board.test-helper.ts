import type { ChessState } from './game';
import { positionKey } from './position';
import type { Position } from './position';

export const players = ['white', 'black'] as const;

export const square = (name: string) =>
  (Number(name[1]) - 1) * 8 + 'abcdefgh'.indexOf(name[0]!);

/** The first four FEN fields. */
export function fromFen(fen: string): Position {
  const [placement, turn, castling, ep] = fen.split(' ');
  const board = placement!
    .split('/')
    .reverse()
    .join('')
    .replace(/\d/g, (run) => '.'.repeat(Number(run)));
  const rights = [...'KQkq'].reduce(
    (bits, letter, index) =>
      castling!.includes(letter) ? bits | (1 << index) : bits,
    0,
  );
  return {
    board,
    turn: turn === 'w' ? 0 : 1,
    castling: rights,
    ep: ep === '-' ? -1 : square(ep!),
  };
}

export function position(fen: string): ChessState {
  const start = fromFen(fen);
  return {
    kind: 'full',
    players,
    ...start,
    history: [positionKey(start)],
    offer: -1,
    end: null,
  };
}
