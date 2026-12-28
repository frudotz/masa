import type { ChessView } from '@masa/game-chess';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Table from './Table.svelte';

const reasons = {
  checkmate: 'chessEndCheckmate',
  resignation: 'endByResignation',
  stalemate: 'chessEndStalemate',
  'insufficient-material': 'chessEndMaterial',
  'fivefold-repetition': 'chessEndFivefold',
  'seventy-five-moves': 'chessEndSeventyFive',
  'threefold-claim': 'endByThreefold',
  'fifty-move-claim': 'chessEndFifty',
  agreement: 'endByAgreement',
} as const;

function outcome({ end }: ChessView): Outcome | null {
  if (!end) return null;
  const draw = end.winner === null;
  return {
    winners: draw ? [0, 1] : [end.winner],
    draw,
    // Resigning against a bare king is a draw: the king alone could never mate.
    reason:
      draw && end.reason === 'resignation'
        ? 'chessEndBareKing'
        : reasons[end.reason],
  };
}

export const ui: GameUi = { Table, Final, outcome };
