<script lang="ts">
  import { chessSymbol, chessSymbols, darkSquares } from './chess';
  import {
    inDrawingOrder,
    squarePoint,
    type Piece,
    type SquareTarget,
  } from './squares';

  interface Props {
    pieces: readonly Piece[];
    flip?: boolean;
    /** Phones get the letters inside the squares, for a larger board. */
    narrow?: boolean;
    last?: readonly number[];
    choices?: ReadonlyMap<number, string>;
    picked?: number | null;
    targets?: readonly SquareTarget[];
    /** The king's square when it is attacked. */
    check?: number | null;
    taken?: readonly number[];
    moving?: number | null;
    label?: string | undefined;
    onsquare?: ((square: number) => void) | undefined;
  }

  let {
    pieces,
    flip = false,
    narrow = false,
    last = [],
    choices = new Map(),
    picked = null,
    targets = [],
    check = null,
    taken = [],
    moving = null,
    label = undefined,
    onsquare = undefined,
  }: Props = $props();

  const light = '#eef0e6';
  const dark = '#7896a8';
  const border = $derived(narrow ? 10 : 40);
  const side = $derived(800 + 2 * border);
  const prefix = $props.id();
  const symbols = $derived(chessSymbols(prefix));
  const files = [...'abcdefgh'];

  function onkeydown(event: KeyboardEvent, square: number): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onsquare?.(square);
  }
</script>

<svg
  class="chess"
  viewBox="{-border} {-border} {side} {side}"
  role={label ? 'group' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  data-testid={label ? 'chess-board' : undefined}
>
  <defs>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
    {@html symbols}
  </defs>
  <rect
    x={-border}
    y={-border}
    width={side}
    height={side}
    rx="5"
    fill={light}
  />
  <rect x="-5" y="-5" width="810" height="810" fill={dark} />
  <rect width="800" height="800" fill={light} />
  <path d={darkSquares} fill={dark} />
  {#each last as square (square)}
    {const { x, y } = $derived(squarePoint(square, flip))}
    <rect {x} {y} width="100" height="100" fill="#e2b93b" opacity=".62" />
  {/each}
  {#if picked !== null}
    {const { x, y } = $derived(squarePoint(picked, flip))}
    <rect {x} {y} width="100" height="100" fill="#e2b93b" />
    <rect
      x={x + 3}
      y={y + 3}
      width="94"
      height="94"
      fill="none"
      stroke="#1d2a2f"
      stroke-width="6"
    />
  {/if}
  <g class={['margin', { narrow }]} text-anchor="middle">
    {#each files as file, i (file)}
      {const column = $derived(flip ? 7 - i : i)}
      {const row = $derived(flip ? i : 7 - i)}
      {#if narrow}
        <text
          x={column * 100 + 90}
          y="796"
          fill={column % 2 ? '#3f5a69' : '#1d2a2f'}
        >
          {file}
        </text>
        <text x="9" y={row * 100 + 22} fill={row % 2 ? '#1d2a2f' : '#3f5a69'}>
          {i + 1}
        </text>
      {:else}
        <text x={column * 100 + 50} y="829" fill="#3f5a69">{file}</text>
        <text x="-22" y={row * 100 + 58} fill="#3f5a69">{i + 1}</text>
      {/if}
    {/each}
  </g>
  {#if check !== null}
    {const { x, y } = $derived(squarePoint(check, flip))}
    <rect
      x={x + 5}
      y={y + 5}
      width="90"
      height="90"
      fill="none"
      stroke="#b5281c"
      stroke-width="10"
    />
  {/if}
  {#each inDrawingOrder(pieces, flip, moving) as piece (piece.id)}
    {const choice = $derived(choices.get(piece.square))}
    {const { x, y } = $derived(squarePoint(piece.square, flip))}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <g
      class={['piece', { gone: taken.includes(piece.square) }]}
      transform="translate({x} {y})"
      role={choice ? 'button' : undefined}
      tabindex={choice ? 0 : undefined}
      aria-label={choice}
      aria-pressed={choice ? picked === piece.square : undefined}
      data-square={piece.square}
      onclick={choice ? () => onsquare?.(piece.square) : undefined}
      onkeydown={choice ? (event) => onkeydown(event, piece.square) : undefined}
    >
      <use
        href="#{chessSymbol(prefix, piece.kind)}"
        x="3"
        width="94"
        height="94"
      />
      {#if choice}
        <rect width="100" height="100" fill="transparent" />
        {#each [0, 1] as ring (ring)}
          <rect class="focus-ring" x="5" y="5" width="90" height="90" />
        {/each}
      {/if}
    </g>
  {/each}
  {#each targets as target (target.square)}
    {const { x, y } = $derived(squarePoint(target.square, flip))}
    <g
      role="button"
      tabindex="0"
      aria-label={target.label}
      data-target={target.square}
      transform="translate({x} {y})"
      onclick={() => onsquare?.(target.square)}
      onkeydown={(event) => onkeydown(event, target.square)}
    >
      <rect width="100" height="100" fill="transparent" />
      {#if target.capture}
        <path
          d="M4 30V4H30M70 4H96V30M96 70V96H70M30 96H4V70"
          fill="none"
          stroke="#1d2a2f"
          stroke-width="8"
        />
      {:else}
        <circle cx="50" cy="50" r="14" fill="#1d2a2f" opacity=".72" />
      {/if}
      {#each [0, 1] as ring (ring)}
        <rect class="focus-ring" x="5" y="5" width="90" height="90" />
      {/each}
    </g>
  {/each}
</svg>

<style>
  .chess {
    width: 100%;
    height: auto;
    overflow: visible;
    filter: drop-shadow(0 6px 5px rgb(0 0 0 / 0.4));
  }
  .margin {
    font:
      700 21px Asap,
      sans-serif;
  }
  .margin.narrow {
    font-size: 24px;
  }
  .piece {
    transition: transform 0.22s ease-in-out;
  }
  .gone {
    opacity: 0;
    transition: opacity 0.15s 0.12s;
  }
</style>
