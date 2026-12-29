<script lang="ts">
  import { packBack } from './pack';

  /* Somebody else's cards, held up. Only how many there are is known here. */
  let { count }: { count: number } = $props();
  const id = $props.id();
</script>

<svg viewBox="-100 -96 200 118" aria-hidden="true">
  <defs>
    <g id="{id}-back">
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html packBack}
    </g>
  </defs>
  {#each { length: count }, i (i)}
    <use
      href="#{id}-back"
      transform="translate(0 120) rotate({(i - (count - 1) / 2) *
        Math.min(
          13,
          39 / Math.max(1, count - 1),
        )}) translate(0 -160) scale(.38)"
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
