import type { PistiView } from '@masa/game-pisti';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

const reasons = {
  score: 'pistiEndScore',
  'hand-limit': 'pistiEndLimit',
  resignation: 'pistiEndResigned',
} as const;

function outcome({
  table: { end, hand, players, scores },
}: PistiView): Outcome | null {
  return (
    end && {
      winners: end.winners,
      draw: end.winners.length === players.length,
      reason: reasons[end.reason],
      values: {
        hands: hand,
        high: Math.max(...scores),
        low: Math.min(...scores),
      },
    }
  );
}

export const ui: GameUi = { Table, Final, Standings, outcome };
