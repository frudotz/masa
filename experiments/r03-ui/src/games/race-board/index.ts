import type { LazyGameModule } from '../manifests.ts';
import RaceBoardStub from './RaceBoardStub.svelte';

export const gameId = 'race-board';
export const Component = RaceBoardStub;

const mod: LazyGameModule = {
  gameId,
  Component
};

export default mod;
