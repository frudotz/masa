import type { GameOption } from '@masa/game-sdk';

/**
 * What tables really agree on before they play. The three forms are one question because each has
 * its own auction and scoring: a pair with fixed spades cannot even be written down here.
 */
export const batakOptions = [
  { id: 'form', values: ['auction', 'pairs', 'spades'], default: 'auction' },
  { id: 'hands', values: [11, 5], default: 11 },
] as const satisfies readonly GameOption[];

export type BatakOptions = {
  readonly form: 'auction' | 'pairs' | 'spades';
  readonly hands: 5 | 11;
};
export const defaultOptions: BatakOptions = { form: 'auction', hands: 11 };
