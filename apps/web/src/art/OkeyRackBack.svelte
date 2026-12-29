<script lang="ts">
  import { paintPlank } from './wood';

  interface Props {
    /** How many tiles stand on it; nothing else is known here. */
    count: number;
    upright?: boolean;
  }

  /* Somebody else's rack: a wooden board, and over it the upper edges of the tiles. `--long` is its
     length. Upright it stands at the left or right side of the table. */
  let { count, upright = false }: Props = $props();
  const shown = $derived(Math.ceil(count / 2));

  function wood(canvas: HTMLCanvasElement) {
    $effect(() => paintPlank(canvas, 600, 46, 420, 47));
  }
</script>

<span class={['back', { upright }]} aria-hidden="true">
  <span class="turned">
    <svg viewBox="0 0 600 24" preserveAspectRatio="none">
      {#each { length: shown }, i (i)}
        <rect
          x={300 + (i - shown / 2) * 66 + 1}
          y="1"
          width="64"
          height="40"
          rx="8"
          fill="#f6eeda"
          stroke="#8a7850"
          stroke-width="1.5"
        />
      {/each}
    </svg>
    <canvas {@attach wood}></canvas>
  </span>
</span>

<style>
  .back {
    position: relative;
    display: block;
    width: var(--long);
    height: calc(var(--long) * 0.135);
  }
  .turned {
    display: block;
    width: var(--long);
    filter: drop-shadow(0 3px 2px rgb(8 26 18 / 0.45));
  }
  .upright {
    width: calc(var(--long) * 0.135);
    height: var(--long);
  }
  .upright .turned {
    position: absolute;
    top: 50%;
    left: 50%;
    translate: -50% -50%;
    rotate: var(--turn, 90deg);
  }
  svg {
    width: 100%;
    height: calc(var(--long) * 0.04);
  }
  canvas {
    display: block;
    width: 100%;
    height: calc(var(--long) * 0.095);
    border-radius: calc(var(--long) * 0.014);
    box-shadow: inset 0 2px 0 #d99a60;
  }
</style>
