import type { GameOption } from '@masa/game-sdk';

/** After how many hands the lowest total wins. */
export const okey101Options = [
  { id: 'hands', values: [9, 5, 3], default: 9 },
] as const satisfies readonly GameOption[];

export type Okey101Options = { readonly hands: 3 | 5 | 9 };
export const defaultOptions: Okey101Options = { hands: 9 };
