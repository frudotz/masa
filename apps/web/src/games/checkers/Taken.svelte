<script lang="ts">
  import { discArt } from '../../art/checkers';

  interface Props {
    piece: 'w' | 'b';
    count: number;
    label: string;
  }

  let { piece, count, label }: Props = $props();
</script>

<!-- Taken discs lie beside the board, overlapping like a row of coins. -->
<svg viewBox="0 0 456 {count > 8 ? 172 : 98}" role="img" aria-label={label}>
  {#each { length: count }, i (i)}
    <g transform="translate({44 + (i % 8) * 52} {52 + (i >> 3) * 74})">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html discArt(piece)}
    </g>
  {/each}
</svg>

<style>
  svg {
    width: 212px;
    max-width: 100%;
    overflow: visible;
  }
  @media (orientation: portrait) {
    svg {
      width: 190px;
    }
  }
</style>
