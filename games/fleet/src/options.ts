import type { GameOption } from '@masa/game-sdk';

export const fleetOptions = [
  // What a hit brings: the turn passes, or the same player shoots until a miss.
  { id: 'hit', values: ['pass', 'again'], default: 'pass' },
] as const satisfies readonly GameOption[];

export type FleetOptions = { readonly hit: 'pass' | 'again' };
export const defaultOptions: FleetOptions = { hit: 'pass' };
