import type { GameOption } from '@masa/game-sdk';

export const backgammonOptions = [
  { id: 'target', values: [1, 3, 5], default: 1 },
  { id: 'mars', values: [2, 3], default: 2 },
] as const satisfies readonly GameOption[];

export type BackgammonOptions = {
  readonly target: 1 | 3 | 5;
  readonly mars: 2 | 3;
};
export const defaultOptions: BackgammonOptions = { target: 1, mars: 2 };
