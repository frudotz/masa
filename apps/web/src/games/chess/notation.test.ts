import { chess, type ChessView, type Move } from '@masa/game-chess';
import { describe, expect, it } from 'vitest';
import { follow, writeGame, writeMove } from './notation';

const players = ['a', 'b'];
const square = (name: string) =>
  name.charCodeAt(0) - 97 + (Number(name[1]) - 1) * 8;

function write(moves: string, letters: string): string[] {
  let view: ChessView = chess.project(chess.create({ players }, null), {
    kind: 'player',
    playerId: 'a',
  });
  return moves.split(' ').map((text) => {
    const promotion = text[4] as Move['promotion'];
    const action = {
      type: 'move' as const,
      from: square(text.slice(0, 2)),
      to: square(text.slice(2, 4)),
      ...(promotion ? { promotion } : {}),
    };
    const after = follow(view, { seat: view.turn, action });
    const written = writeMove(view, after, action, letters);
    view = after;
    return written;
  });
}

describe('writing chess moves', () => {
  it('writes captures, castling and mate with Turkish letters', () => {
    expect(write('e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 e1g1 f6e4', 'AFKVŞ')).toEqual([
      'e4',
      'e5',
      'Af3',
      'Ac6',
      'Fc4',
      'Af6',
      'O-O',
      'Axe4',
    ]);
    expect(write('e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7', 'NBRQK').at(-1)).toBe(
      'Qxf7#',
    );
  });

  it('tells two knights apart and writes en passant and promotion', () => {
    expect(write('g1f3 a7a6 d2d3 a6a5 b1d2', 'NBRQK').at(-1)).toBe('Nbd2');
    expect(write('e2e4 a7a6 e4e5 d7d5 e5d6', 'NBRQK').at(-1)).toBe('exd6');
    expect(
      write('a2a4 b7b5 a4b5 a7a6 b5a6 h7h6 a6a7 h6h5 a7b8q', 'NBRQK').at(-1),
    ).toBe('axb8=Q');
  });
});

describe('writing a whole match', () => {
  it('writes every move from the start, with who played it', () => {
    const move = (seat: 0 | 1, from: string, to: string) => ({
      seat,
      action: { type: 'move' as const, from: square(from), to: square(to) },
    });
    expect(
      writeGame(
        [move(0, 'e2', 'e4'), move(1, 'e7', 'e5'), move(0, 'g1', 'f3')],
        'NBRQK',
      ),
    ).toEqual([
      { white: true, text: 'e4' },
      { white: false, text: 'e5' },
      { white: true, text: 'Nf3' },
    ]);
  });
});
