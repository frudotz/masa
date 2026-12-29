<script lang="ts">
  import type { Okey101View } from '@masa/game-okey-101';
  import OkeyTile from '../../art/OkeyTile.svelte';
  import type { FinalProps } from '../types';
  import { faceOfTile } from '../okey/names';
  import Laid from './Laid.svelte';

  /* The cloth as it was left, seen a little smaller. It is drawn at 640 by 540. */
  let { view, seat, names }: FinalProps<Okey101View> = $props();
  let width = $state(400);
  const cloth = {
    width: 570,
    height: 480,
    wide: false,
    core: { w: 0, h: 0 },
    head: 0,
    largest: 46,
  };
</script>

<div
  class="felt"
  aria-hidden="true"
  bind:clientWidth={width}
  style:--scale={width / 640}
>
  <div class="cloth">
    {#if view.table.rows.length}
      <Laid table={view.table} {names} me={seat ?? 0} {cloth} quiet />
    {:else}
      <span class="indicator">
        <OkeyTile face={faceOfTile(view.table.indicator)} />
      </span>
    {/if}
  </div>
</div>

<style>
  .felt {
    position: relative;
    overflow: hidden;
    aspect-ratio: 640 / 540;
    border-radius: 3cqw;
    background: #1f5a48;
    box-shadow:
      inset 0 0 0 10px #5b3018,
      inset 0 0 0 12px #35190b;
  }
  .cloth {
    position: absolute;
    top: 0;
    left: 0;
    width: 570px;
    height: 480px;
    scale: var(--scale);
    translate: calc(35px * var(--scale)) calc(30px * var(--scale));
    transform-origin: 0 0;
  }
  .indicator {
    position: absolute;
    top: 170px;
    left: 245px;
    width: 110px;
  }
</style>
