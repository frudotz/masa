import type { LazyGameModule } from '../manifests.ts';
import FleetBoard from './FleetBoard.svelte';

export const gameId = 'fleet';
export const Component = FleetBoard;

const mod: LazyGameModule = {
  gameId,
  Component
};

export default mod;
