<script lang="ts">
  import { penLine, pen, penStroke } from '../../art/notebook';
  import { shortName, wobble } from '../../art/draw';

  interface Props {
    /** The two columns, own side first. */
    names: readonly [string, string];
    scores: readonly [number, number];
    label: string;
    testId?: string;
  }

  let { names, scores, label, testId }: Props = $props();

  /* A leaf of squared paper with a column for each side. A stroke for every ten, five of them
     closed to a gate, as Pişti is written down; the sum stands below. */
  const strokes = $derived.by(() => {
    const random = wobble(21);
    let path =
      penLine(random, 12, 44, 188, 43, 1.4) +
      penLine(random, 100, 10, 101, 164, 1.6);
    scores.forEach((score, column) => {
      const tens = Math.min(20, Math.floor(score / 10));
      for (let ten = 0; ten < tens; ten++) {
        const gate = Math.floor(ten / 5);
        const x = 12 + column * 100 + (gate % 2) * 40;
        const y = 56 + Math.floor(gate / 2) * 34;
        const part = ten % 5;
        path +=
          part === 0
            ? penLine(random, x, y, x + 32, y, 1.2)
            : part === 4
              ? penLine(random, x, y + 24, x + 32, y + 23, 1.2)
              : penLine(
                  random,
                  x + part * 12 - 8,
                  y - 1,
                  x + part * 12 - 8,
                  y + 24,
                  1.2,
                );
      }
    });
    return penStroke(path, pen.blue, 2.6);
  });
  const grid =
    Array.from({ length: 9 }, (_, i) => `M${i * 20 + 20} 0V172`).join('') +
    Array.from({ length: 8 }, (_, i) => `M0 ${i * 20 + 20}H200`).join('');
</script>

<svg viewBox="0 0 200 172" role="img" aria-label={label} data-testid={testId}>
  <path d="M0 0H200V172H0z" fill="#fdfdfb" />
  <path d={grid} stroke="#cbdbea" />
  {#each names as name, i (i)}
    <text x={50 + i * 100} y="34">{shortName(name, 9)}</text>
    <text class="sum" x={50 + i * 100} y="160">{scores[i]}</text>
  {/each}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- pen strokes made of numbers -->
  {@html strokes}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
    filter: drop-shadow(0 3px 3px rgb(6 20 32 / 0.45));
  }
  text {
    font: 30px var(--hand);
    text-anchor: middle;
    fill: #1c3f94;
  }
  .sum {
    font-size: 40px;
  }
</style>
