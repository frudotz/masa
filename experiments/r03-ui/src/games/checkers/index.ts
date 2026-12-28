import type { LazyGameModule } from '../manifests.ts';
import CheckersBoard from './CheckersBoard.svelte';

export const gameId = 'checkers';
export const Component = CheckersBoard;

const mod: LazyGameModule = {
  gameId,
  Component
};

export default mod;
