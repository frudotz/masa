import type { CardView } from '@masa/game-color-cards';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

const reasons = {
  empty: 'cardsEndEmpty',
  limit: 'cardsEndLimit',
  'last-player': 'raceEndLastPlayer',
} as const;

function outcome({ table: { end } }: CardView): Outcome | null {
  return (
    end && {
      winners: end.winners,
      draw: false,
      reason: reasons[end.reason],
      ...(end.score === null ? {} : { values: { score: end.score } }),
    }
  );
}

export const ui: GameUi = { Table, Final, Standings, outcome };
