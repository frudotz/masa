<script lang="ts">
  import PackCard from '../../art/PackCard.svelte';
  import { faceOf } from './names';

  interface Props {
    count: number;
    /** Cards that made a pişti, laid crosswise and open. */
    pistis: readonly number[];
    /** To which side they stick out. */
    to?: 'left' | 'right';
  }

  /* What one side has captured: face down, as thick as it is, in units of a card's width. */
  let { count, pistis, to = 'right' }: Props = $props();

  const layers = $derived(Math.min(13, Math.ceil(count / 3)));
  const lift = 0.024;
  const turns = [-3, 2, -1, 4, 0, -4, 3];
  /** Each one lies a little lower, so that every index can be read. */
  const step = $derived(Math.min(0.3, 0.9 / Math.max(1, pistis.length - 1)));
</script>

<div class={['heap', to]} aria-hidden="true">
  {#if layers > 1}
    {#each { length: layers - 1 }, i (i)}
      <span
        class="back"
        style:translate="0 calc(var(--s) * {-i * lift})"
        style:rotate="{turns[i % 7]}deg"
      >
        <PackCard face={null} />
      </span>
    {/each}
  {/if}
  {#each pistis as card, i (card)}
    <span
      class="cross"
      style:top="calc(var(--s) * {i * step - layers * lift - 0.16})"
      data-pisti={card}
    >
      <PackCard face={faceOf(card)} />
    </span>
  {/each}
  {#if layers > 0}
    <span
      class="back"
      style:translate="0 calc(var(--s) * {-layers * lift})"
      style:rotate="1deg"
    >
      <PackCard face={null} />
    </span>
  {/if}
</div>

<style>
  .heap {
    /* 1.4 is the height of a card. */
    position: relative;
    width: calc(var(--s) * 1.72);
    height: calc(var(--s) * 1.5);
  }
  span {
    position: absolute;
    width: var(--s);
  }
  .back {
    bottom: 0;
    left: 0;
    filter: drop-shadow(0 1px 1px rgb(6 20 32 / 0.5));
  }
  .left .back {
    right: 0;
    left: auto;
  }
  .cross {
    left: calc(var(--s) * 0.5);
    rotate: 90deg;
    filter: drop-shadow(1px 0 1px rgb(6 20 32 / 0.5));
  }
  .left .cross {
    right: calc(var(--s) * 0.5);
    left: auto;
    rotate: -90deg;
  }
</style>
