<script lang="ts">
  import {
    cellSize,
    hitMark,
    missMark,
    pen,
    seaFrame,
    shipArt,
    sunkRing,
    type Hull,
  } from './notebook';

  interface Props {
    seed: number;
    ships?: readonly Hull[];
    /** Oldest first; `hit` is null while nobody has answered. */
    shots?: readonly { readonly cell: number; readonly hit: boolean | null }[];
    /** Ringed in red. */
    sunk?: readonly Hull[];
    /** Marker pen over this cell. */
    last?: number | null;
  }

  let {
    seed,
    ships = [],
    shots = [],
    sunk = [],
    last = null,
  }: Props = $props();

  const frame = $derived(seaFrame(seed));
  const hulls = $derived(ships.map((ship) => shipArt(ship)).join(''));
  const rings = $derived(sunk.map(sunkRing).join(''));
  const x = $derived(((last ?? 0) % 10) * cellSize);
  const y = $derived(Math.floor((last ?? 0) / 10) * cellSize);
</script>

{#if last !== null}
  <path
    d="M{x + 3} {y + 9}l34-3l1 11l-35 3l0 11l35-2"
    fill="none"
    stroke="#ffe14d"
    stroke-width="12"
    stroke-linecap="square"
    opacity=".85"
  />
{/if}
<!-- eslint-disable svelte/no-at-html-tags -- pen strokes made of numbers -->
{@html frame}
<g data-ships={ships.length}>{@html hulls}</g>
{@html rings}
{#each shots as { cell, hit } (cell)}
  {#if hit === null}
    <text
      x={(cell % 10) * cellSize + 20}
      y={Math.floor(cell / 10) * cellSize + 31}
      text-anchor="middle"
      font-family="Patrick Hand"
      font-size="32"
      fill={pen.blue}
    >
      ?
    </text>
  {:else}
    <g class={{ fresh: cell === last }}>
      {@html hit ? hitMark(cell) : missMark(cell)}
    </g>
  {/if}
{/each}

<style>
  .fresh :global(path) {
    stroke-dasharray: 130;
    animation: draw 0.34s ease-out;
  }
  @keyframes draw {
    from {
      stroke-dashoffset: 130;
    }
    to {
      stroke-dashoffset: 0;
    }
  }
</style>
