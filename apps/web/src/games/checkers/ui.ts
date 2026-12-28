import type { CheckersView } from '@masa/game-checkers';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Table from './Table.svelte';

const reasons = {
  'no-moves': 'checkersEndNoMoves',
  resignation: 'endByResignation',
  'one-piece-each': 'checkersEndOneEach',
  'threefold-repetition': 'endByThreefold',
  'no-progress': 'checkersEndNoProgress',
  agreement: 'endByAgreement',
} as const;

function outcome({ end }: CheckersView): Outcome | null {
  return (
    end && {
      winners: end.winner === null ? [0, 1] : [end.winner],
      draw: end.winner === null,
      reason: reasons[end.reason],
    }
  );
}

export const ui: GameUi = { Table, Final, outcome };
