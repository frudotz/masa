import type { GameOption } from '@masa/game-sdk';

export const raceOptions = [
  // Rolls in one turn for a player who has pawns in the yard and none on the track.
  { id: 'tries', values: [3, 1], default: 3 },
  // What sending a rival back brings: the turn passes, or the same player rolls again.
  { id: 'hit', values: ['pass', 'again'], default: 'pass' },
  { id: 'block', values: ['no', 'yes'], default: 'no' },
] as const satisfies readonly GameOption[];

export type RaceOptions = {
  readonly tries: 1 | 3;
  readonly hit: 'pass' | 'again';
  readonly block: 'no' | 'yes';
};
export const defaultOptions: RaceOptions = {
  tries: 3,
  hit: 'pass',
  block: 'no',
};
