import type { GameOption } from '@masa/game-sdk';

/** The match score that ends the match at the end of a hand. */
export const pistiOptions = [
  { id: 'target', values: [101, 151], default: 101 },
] as const satisfies readonly GameOption[];

export type PistiOptions = { readonly target: 101 | 151 };
export const defaultOptions: PistiOptions = { target: 101 };
