import type { GameOption } from '@masa/game-sdk';

export const colorCardsOptions = [
  { id: 'stack', values: ['no', 'yes'], default: 'no' },
] as const satisfies readonly GameOption[];

export type ColorCardsOptions = { readonly stack: 'no' | 'yes' };
