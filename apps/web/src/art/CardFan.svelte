<script module lang="ts">
  /** More cards than this look the same; the number beside the fan says how many. */
  const most = 12;
</script>

<script lang="ts">
  import { cardBack } from './cards';

  /* Somebody else's cards. Only how many there are is known here. */
  let { count }: { count: number } = $props();

  const id = $props.id();
  const shown = $derived(Math.min(count, most));
  const spread = $derived(Math.min(9, 52 / Math.max(shown, 1)));
</script>

<svg viewBox="-92 -172 184 116" aria-hidden="true">
  <defs>
    <g id="{id}-back">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html cardBack}
    </g>
  </defs>
  {#each { length: shown }, i (i)}
    <use
      href="#{id}-back"
      transform="rotate({(i - (shown - 1) / 2) *
        spread}) translate(0 -122) scale(.3)"
    />
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    overflow: visible;
  }
</style>
