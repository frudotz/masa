<script lang="ts">
  import type { BatakView } from '@masa/game-batak';
  import type { FinalProps } from '../types';
  import Trick from './Trick.svelte';
  import PackFan from '../../art/PackFan.svelte';
  let { view, seat, names }: FinalProps<BatakView> = $props();
  const plays = $derived(
    view.table.trick.length ? view.table.trick : view.table.played.slice(-4),
  );
</script>

<div class="cloth">
  <div>
    {#if plays.length}<Trick {plays} {names} me={seat ?? 0} />{:else}<PackFan
        count={5}
      />{/if}
  </div>
</div>

<style>
  .cloth {
    background: #124b45;
    aspect-ratio: 1.12;
    display: grid;
    place-items: center;
    outline: 1px dashed #c5ae72;
    outline-offset: -6px;
  }
  .cloth > div {
    width: 25%;
  }
</style>
