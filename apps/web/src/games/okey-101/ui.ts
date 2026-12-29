import type { Okey101View } from '@masa/game-okey-101';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

const reasons = {
  'hand-limit': 'okey101EndLimit',
  resignation: 'okey101EndResigned',
} as const;

function outcome({ table: { end, hand } }: Okey101View): Outcome | null {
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
