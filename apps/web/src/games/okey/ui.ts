import type { OkeyView } from '@masa/game-okey';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

const reasons = {
  score: 'okeyEndScore',
  'hand-limit': 'okeyEndLimit',
  resignation: 'okeyEndResigned',
} as const;

function outcome({ table: { end, hand } }: OkeyView): Outcome | null {
  return (
    end && {
      winners: end.winners,
      draw: false,
      reason: reasons[end.reason],
      values: { hands: hand },
    }
  );
}

export const ui: GameUi = { Table, Final, Standings, outcome };
