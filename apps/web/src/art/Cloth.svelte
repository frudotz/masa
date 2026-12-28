<script lang="ts">
  import { round } from './draw';

  interface Props {
    width: number;
    height: number;
    /** Size of the stitches; the border is 44 of them wide. */
    scale: number;
  }

  /* A dark tablecloth with a cross-stitched border, tulip after tulip. */
  let { width, height, scale }: Props = $props();
  const id = $props.id();

  const tulip = [
    '...x.x.x...',
    '...xxxxx...',
    '...xxxxx...',
    '....xxx....',
    '.x...x...x.',
    '.xx..x..xx.',
    '..xx.x.xx..',
    '...xxxxx...',
    '.....x.....',
  ];
  const step = 3.4;
  const cross = (x: number, y: number) =>
    `M${round(x)} ${round(y)}l2.7 2.7m0-2.7l-2.7 2.7`;
  const stitches =
    tulip
      .flatMap((row, y) =>
        [...row].map((c, x) =>
          c === 'x' ? cross(x * step + 4, y * step + 3) : '',
        ),
      )
      .join('') +
    Array.from({ length: 14 }, (_, x) => cross(x * step, 37)).join('');

  const sides = $derived([
    { x: 0, y: 0, turn: 0, long: width },
    { x: width, y: 0, turn: 90, long: height },
    { x: width, y: height, turn: 180, long: width },
    { x: 0, y: height, turn: 270, long: height },
  ]);
</script>

<defs>
  <pattern
    id="{id}-stitch"
    width="47.6"
    height="44"
    patternUnits="userSpaceOnUse"
  >
    <path
      d={stitches}
      stroke="#8d4552"
      stroke-width="1.2"
      fill="none"
      stroke-linecap="round"
    />
  </pattern>
</defs>
{#each sides as { x, y, turn, long } (turn)}
  <g transform="translate({x} {y}) rotate({turn}) scale({scale})">
    <path
      d="M0 0H{long / scale}L{long / scale - 44} 44H44z"
      fill="url(#{id}-stitch)"
    />
  </g>
{/each}
