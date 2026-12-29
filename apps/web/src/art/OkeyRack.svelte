<script lang="ts">
  import type { Snippet } from 'svelte';
  import { rackSide, rackTall, rackWidth, shelf } from './okey';
  import { paintPlank } from './wood';

  interface Props {
    /** Length of a shelf in quarters of a tile. */
    units: number;
    shelves?: number;
    /** Pixels of the wood drawing. */
    detail?: number;
    /** Stand the tiles here with `place`. */
    children?: Snippet;
  }

  /* The wooden rack with its shelves, seen by the one who plays from it. Everything is measured
     in `--t`, the width of a tile, which whoever draws the rack sets. */
  let {
    units,
    shelves = 2,
    detail = 900,
    children = undefined,
  }: Props = $props();

  const width = $derived(rackWidth(units));
  const height = $derived(rackTall(shelves));
  function wood(canvas: HTMLCanvasElement) {
    $effect(() => paintPlank(canvas, width * 60, height * 60, detail));
  }
</script>

<div
  class={['rack', { cut: units < 40 }]}
  style:--wide={width}
  style:--high={height}
  style:--side={rackSide(units)}
>
  <canvas {@attach wood} aria-hidden="true"></canvas>
  <svg
    viewBox="0 0 {width * 100} {height * 100}"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {#each { length: shelves }, row (row)}
      {const top = $derived(row * shelf.pitch * 100)}
      {const foot = $derived(top + (shelf.pitch - shelf.lip) * 100)}
      <!-- The back of the shelf lies in shade, its lip catches the light. -->
      <path d="M0 {top}H{width * 100}V{foot}H0z" fill="#3d1c0a" opacity=".3" />
      <path d="M0 {foot}H{width * 100}" stroke="#2b1206" stroke-width="3" />
      <path d="M0 {foot + 3}H{width * 100}" stroke="#e3a56c" stroke-width="3" />
    {/each}
  </svg>
  {@render children?.()}
</div>

<style>
  .rack {
    position: relative;
    flex: none;
    width: calc(var(--t) * var(--wide));
    height: calc(var(--t) * var(--high));
    border-radius: calc(var(--t) * 0.12);
    box-shadow:
      0 calc(var(--t) * 0.07) 0 #562b12,
      0 calc(var(--t) * 0.13) calc(var(--t) * 0.12) rgb(8 26 18 / 0.5);
  }
  canvas,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border-radius: inherit;
  }
  svg {
    overflow: hidden;
  }
  .cut {
    border-radius: 0;
  }
</style>
