<script lang="ts">
  import { okeyFace, type OkeyView } from '@masa/game-okey';
  import { rackSide, shelf } from '../../art/okey';
  import OkeyRack from '../../art/OkeyRack.svelte';
  import OkeyTile from '../../art/OkeyTile.svelte';
  import { faceOfTile } from './names';
  import { flow, narrow } from './rack';

  /* The winner turns the rack round, so that everybody can see the sets. `--t` is one tile. */
  let {
    table,
    label = undefined,
  }: { table: OkeyView['table']; label?: string | undefined } = $props();

  const okey = $derived(okeyFace(table.indicator));
  const rack = $derived(flow(table.result?.sets ?? [], narrow));
</script>

<div role={label ? 'img' : undefined} aria-label={label}>
  <OkeyRack units={narrow} detail={620}>
    {#each rack as [tile, row, x] (tile)}
      <span
        class="tile"
        style:left="calc(var(--t) * {rackSide(narrow) + x / 4})"
        style:top="calc(var(--t) * {row * shelf.pitch + shelf.above})"
        data-set-tile={tile}
      >
        <OkeyTile face={faceOfTile(tile)} wild={tile % 52 === okey} />
      </span>
    {/each}
  </OkeyRack>
</div>

<style>
  .tile {
    position: absolute;
    width: var(--t);
  }
</style>
