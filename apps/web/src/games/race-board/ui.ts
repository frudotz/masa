import type { RaceView } from '@masa/game-race-board';
import type { GameUi, Outcome } from '../types';
import Final from './Final.svelte';
import Standings from './Standings.svelte';
import Table from './Table.svelte';

const reasons = {
  finished: 'raceEndFinished',
  'last-player': 'raceEndLastPlayer',
  'round-limit': 'raceEndRoundLimit',
} as const;

function outcome({ end }: RaceView): Outcome | null {
  return (
    end && { winners: end.winners, draw: false, reason: reasons[end.reason] }
  );
}

export const ui: GameUi = { Table, Final, Standings, outcome };
