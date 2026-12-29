<script lang="ts">
  import type { PistiView } from '@masa/game-pisti';
  import type { FinalProps } from '../types';
  import Heap from './Heap.svelte';
  import { openHeap } from './names';
  import Opened from './Opened.svelte';

  /* The heap that decided the match, on a corner of the towel. */
  let { view }: FinalProps<PistiView> = $props();
  const table = $derived(view.table);
  const side = $derived((table.end?.winners[0] ?? 0) % 2);
  const heap = $derived(
    table.result &&
      openHeap(table.result.captured[side]!, table.pistiCards[side]!),
  );
</script>

<div class="wrap" aria-hidden="true">
  <div class="towel">
    <Heap
      count={table.capturedCounts[side]!}
      pistis={table.pistiCards[side]!}
    />
    {#if heap}
      <div class="counted">
        <Opened {heap} wide={Math.max(4, heap.wide)} />
      </div>
    {/if}
  </div>
</div>

<style>
  .wrap {
    container-type: inline-size;
  }
  .towel {
    --s: 21cqw;
    --most: 19cqw;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 7cqw;
    aspect-ratio: 1.16;
    padding: 0 8cqw;
    border: solid #eadfc4;
    border-width: 0 1.2cqw;
    background: #1f4460;
    box-shadow:
      inset 1.4cqw 0 #1f4460,
      inset -1.4cqw 0 #1f4460,
      inset 4.6cqw 0 #2c5a79,
      inset -4.6cqw 0 #2c5a79;
  }
  .counted {
    width: 100%;
    container-type: inline-size;
  }
</style>
