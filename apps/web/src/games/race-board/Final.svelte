<script lang="ts">
  import { cornerOf, type RaceView } from '@masa/game-race-board';
  import RaceBoard from '../../art/RaceBoard.svelte';
  import type { FinalProps } from '../types';
  import { namesByCorner, pawnsOf } from './pawns';

  let { view, seat, names }: FinalProps<RaceView> = $props();
  const winner = $derived(view.end?.winners[0]);
</script>

<RaceBoard
  pawns={pawnsOf(view)}
  names={namesByCorner(names)}
  bottom={cornerOf(seat ?? 0, names.length)}
  cheer={winner === undefined ? null : cornerOf(winner, names.length)}
/>
