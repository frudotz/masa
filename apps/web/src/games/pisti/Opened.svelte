<script lang="ts">
  import PackCard from '../../art/PackCard.svelte';
  import { faceOf, type openHeap } from './names';

  interface Props {
    heap: ReturnType<typeof openHeap>;
    /** Room to leave in cards, so that both heaps have cards of one size. */
    wide: number;
  }

  let { heap, wide }: Props = $props();
</script>

<div class="row" style:--wide={wide} aria-hidden="true">
  {#if heap.others}
    <span class="others">
      {#each { length: Math.min(6, Math.ceil(heap.others / 4)) }, i (i)}
        <span
          style:translate="0 {i * -1.2}px"
          style:rotate="{[-2, 2, 0][i % 3]}deg"
        >
          <PackCard face={null} />
        </span>
      {/each}
    </span>
  {/if}
  {#each heap.items as { card, cross } (card)}
    <span class={{ cross }}><PackCard face={faceOf(card)} /></span>
  {/each}
</div>

<style>
  .row {
    /* Never wider than the place it gets. */
    --s: min(var(--most, 64px), 100cqw / var(--wide));
    display: flex;
    align-items: center;
    height: calc(var(--most, 64px) * 1.4);
  }
  .others {
    position: relative;
    height: calc(var(--s) * 1.4);
    margin-right: calc(var(--s) * 0.12);
  }
  .others span {
    position: absolute;
    inset: 0;
    margin: 0;
  }
  span {
    flex: none;
    width: var(--s);
    margin-right: calc(var(--s) * -0.48);
    filter: drop-shadow(0 2px 2px rgb(6 20 32 / 0.45));
  }
  .cross {
    margin: 0 calc(var(--s) * -0.4) 0 calc(var(--s) * 0.2);
    rotate: 90deg;
  }
</style>
