import { formOf, type Okey101View } from '@masa/game-okey-101';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

const reasons = {
  'hand-limit': 'okey101EndLimit',
  resignation: 'okey101EndResigned',
} as const;

function outcome({ table }: Okey101View): Outcome | null {
  const { end, hand } = table;
  if (!end) return null;
  const paired = formOf(table) === 'pairs';
  // Two sides with the same sum: nobody has beaten anybody.
  const draw = paired && end.winners.length === table.players.length;
  const pairReason =
    end.reason === 'resignation'
      ? 'okey101PairsResigned'
      : draw
        ? 'okey101PairsDraw'
        : 'okey101PairsLimit';
  return {
    winners: end.winners,
    draw,
    reason: paired ? pairReason : reasons[end.reason],
    values: { hands: hand },
  };
}

export const ui: GameUi = { Table, Final, Standings, outcome };
