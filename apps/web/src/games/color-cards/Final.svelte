<script lang="ts">
  import { cards, type CardView } from '@masa/game-color-cards';
  import { cardArt, cardBack } from '../../art/cards';
  import Cloth from '../../art/Cloth.svelte';
  import type { FinalProps } from '../types';

  let { view }: FinalProps<CardView> = $props();
  const last = $derived(cards[view.table.top]!);
</script>

<svg viewBox="0 0 620 540" aria-hidden="true">
  <rect width="620" height="540" fill="#581d2a" />
  <Cloth width={620} height={540} scale={1} />
  <!-- eslint-disable svelte/no-at-html-tags -- our own constant drawings -->
  {#each [6, 3, 0] as lift (lift)}
    <g transform="translate({190 - lift} {270 + lift}) scale(.82)">
      {@html cardBack}
    </g>
  {/each}
  <g transform="translate(414 272) rotate(6)">
    {@html cardArt(last, last.colour === null ? view.table.colour : null)}
  </g>
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
</style>
