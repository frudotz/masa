import { describe, expect, it } from 'vitest';
import { fromFen } from './board.test-helper';
import { legalMoves, play, startPosition } from './position';
import type { Position } from './position';

function perft(position: Position, depth: number): number {
  const moves = legalMoves(position);
  if (depth === 1) return moves.length;
  return moves.reduce(
    (nodes, move) => nodes + perft(play(position, move), depth - 1),
    0,
  );
}

// Node counts: https://www.chessprogramming.org/Perft_Results (accessed 2026-12-28).
describe('perft', () => {
  it.each([
    ['initial position', startPosition, [20, 400, 8902, 197281]],
    [
      'position 2 (Kiwipete)',
      fromFen(
        'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -',
      ),
      [48, 2039, 97862],
    ],
    [
      'position 3',
      fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -'),
      [14, 191, 2812, 43238],
    ],
    [
      'position 4',
      fromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -'),
      [6, 264, 9467],
    ],
    [
      'position 5',
      fromFen('rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ -'),
      [44, 1486, 62379],
    ],
  ])(
    '%s',
    (_, position, counts) => {
      expect(counts.map((__, i) => perft(position, i + 1))).toEqual(counts);
    },
    30_000,
  );
});
