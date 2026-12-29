<script lang="ts">
  import type { OkeyView } from '@masa/game-okey';
  import OkeyTile from '../../art/OkeyTile.svelte';
  import type { FinalProps } from '../types';
  import { faceOfTile } from './names';
  import WinningRack from './WinningRack.svelte';

  let { view }: FinalProps<OkeyView> = $props();
  const table = $derived(view.table);
  const winner = $derived(table.result?.winner ?? null);
  const last = $derived(
    winner === null ? undefined : table.discards[winner]!.at(-1),
  );
</script>

<div class="wrap" aria-hidden="true">
  <div class="felt">
    <div class="middle">
      <span class="tile"><OkeyTile face={faceOfTile(table.indicator)} /></span>
      {#if last !== undefined}
        <span class="tile last"><OkeyTile face={faceOfTile(last)} /></span>
      {/if}
    </div>
    <WinningRack {table} />
  </div>
</div>

<style>
  .wrap {
    container-type: inline-size;
  }
  .felt {
    --t: 10.6cqw;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 7cqw;
    aspect-ratio: 1.16;
    border: 2.4cqw solid #5b3018;
    border-radius: 3cqw;
    background: #1f5a48;
  }
  .middle {
    display: flex;
    gap: 2cqw;
  }
  .tile {
    width: var(--t);
  }
  .last {
    rotate: 7deg;
  }
</style>
