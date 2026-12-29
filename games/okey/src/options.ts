import type { GameOption } from '@masa/game-sdk';

/** What everybody starts with. */
export const okeyOptions = [
  { id: 'points', values: [20, 10], default: 20 },
] as const satisfies readonly GameOption[];

export type OkeyOptions = { readonly points: 10 | 20 };
export const defaultOptions: OkeyOptions = { points: 20 };
