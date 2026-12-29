import type { BackgammonView } from '@masa/game-backgammon';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Table from './Table.svelte';

function outcome({ end, series }: BackgammonView): Outcome | null {
  return (
    end && {
      winners: [end.winner],
      draw: false,
      reason:
        end.reason === 'resignation'
          ? 'endByResignation'
          : series
            ? 'tavlaMatchWon'
            : end.points === 2
              ? 'tavlaEndMars'
              : 'tavlaEndSingle',
    }
  );
}

export const ui: GameUi = { Table, Final, outcome };
