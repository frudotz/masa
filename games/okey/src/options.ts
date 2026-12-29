import type { GameOption } from '@masa/game-sdk';

/** What everybody starts with. */
export const okeyOptions = [
  { id: 'points', values: [20, 10], default: 20 },
  { id: 'colour', values: ['no', 'yes'], default: 'no' },
] as const satisfies readonly GameOption[];

export type OkeyOptions = {
  readonly points: 10 | 20;
  readonly colour: 'no' | 'yes';
};
export const defaultOptions: OkeyOptions = { colour: 'no', points: 20 };
