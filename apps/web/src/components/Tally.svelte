<script lang="ts">
  import { pen, penLine, penStroke } from '../art/notebook';
  import { shortName, wobble } from '../art/draw';
  import type { RoomExtras } from '../lib/connection/room-extras';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    rows: RoomExtras['tally'];
  }

  let { rows }: Props = $props();
  const shown = $derived(rows.slice(0, 6));
  const height = $derived(66 + shown.length * 34);

  /* A strip torn from squared paper, with a stroke for every match won. */
  const paper = $derived.by(() => {
    let grid = '';
    for (let i = 1; i < 16; i++) grid += `M${i * 20} 0V${height - 3}`;
    for (let i = 1; i * 20 < height - 4; i++) grid += `M0 ${i * 20}H320`;
    let edge = `M0 0H320V${height}`;
    for (let x = 300, i = 0; x >= 0; x -= 20, i++)
      edge += `L${x} ${height + [5, 0, 4, -1][i % 4]!}`;
    return { grid, edge: `${edge}z` };
  });
  const strokes = $derived.by(() => {
    const random = wobble(12);
    let path = '';
    shown.forEach(({ wins }, i) => {
      const y = 60 + i * 34;
      if (wins === 0) path += penLine(random, 164, y + 3, 178, y + 2, 1);
      // Bundles of five, the fifth across. More than ten are written as a number.
      for (let n = 0; n < (wins > 10 ? 0 : wins); n++) {
        const x = 166 + Math.floor(n / 5) * 78 + (n % 5) * 14;
        path +=
          n % 5 === 4
            ? penLine(random, x - 62, y + 12, x - 2, y - 8, 1.6)
            : penLine(random, x, y - 9, x - 3, y + 14, 1.6);
      }
    });
    path +=
      penLine(random, 150, 44, 148, height - 12, 1.5) +
      penLine(random, 16, 43, 284, 42, 1.5);
    return penStroke(path, pen.blue, 3);
  });
  const spoken = $derived(
    tLocale($preferences.locale, 'endTonightLabel', {
      list: rows.map(({ name, wins }) => `${name} ${wins}`).join(', '),
    }),
  );
</script>

<svg
  viewBox="0 0 320 {height + 6}"
  role="img"
  aria-label={spoken}
  data-testid="tally"
>
  <path d={paper.edge} fill="#fdfdfb" />
  <path d={paper.grid} stroke="#bcd0e6" />
  <text x="22" y="33">{tLocale($preferences.locale, 'endTonight')}</text>
  {#each shown as { name, wins }, i (name)}
    <text x="22" y={70 + i * 34}>{shortName(name, 10)}</text>
    {#if wins > 10}<text x="164" y={70 + i * 34}>{wins}</text>{/if}
  {/each}
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- pen strokes made of numbers -->
  {@html strokes}
</svg>

<style>
  svg {
    width: 100%;
    height: auto;
    overflow: visible;
  }
  text {
    font: 27px var(--hand);
    fill: #1c3f94;
  }
</style>
