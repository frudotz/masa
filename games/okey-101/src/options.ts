import type { GameOption } from '@masa/game-sdk';

/**
 * `form`: everybody for themselves, or partners who sit opposite and add their totals.
 * `hands`: after how many hands the lowest total wins.
 */
export const okey101Options = [
  { id: 'form', values: ['solo', 'pairs'], default: 'solo' },
  { id: 'hands', values: [9, 5, 3], default: 9 },
  { id: 'rising', values: ['no', 'yes'], default: 'no' },
] as const satisfies readonly GameOption[];

export type Okey101Options = {
  readonly form: 'solo' | 'pairs';
  readonly hands: 3 | 5 | 9;
  readonly rising: 'no' | 'yes';
};
export const defaultOptions: Okey101Options = {
  form: 'solo',
  hands: 9,
  rising: 'no',
};
