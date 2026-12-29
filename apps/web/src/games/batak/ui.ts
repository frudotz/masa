import type { BatakView } from '@masa/game-batak';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

export function outcome({
  table: { end, players, hand, scores },
}: BatakView): Outcome | null {
  if (!end) return null;
  return {
    winners: end.winners,
    draw: end.winners.length === players.length,
    reason: end.reason === 'score' ? 'batakEnd' : 'batakResign',
    about: players.findIndex((_, i) => !end.winners.includes(i)),
    values: { hands: hand, high: Math.max(...scores) },
  };
}
export const ui: GameUi = { Table, Final, Standings, outcome };
