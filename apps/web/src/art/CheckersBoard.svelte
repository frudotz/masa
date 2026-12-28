<script lang="ts">
  import { boardLines, discArt } from './checkers';
  import {
    inDrawingOrder,
    squarePoint,
    type Piece,
    type SquareTarget,
  } from './squares';
  import { paintBoard } from './wood';

  interface Props {
    pieces: readonly Piece[];
    flip?: boolean;
    /** Phones get a thin frame without letters, for larger squares. */
    narrow?: boolean;
    last?: readonly number[];
    choices?: ReadonlyMap<number, string>;
    /** Ring the pieces that can move, because taking is compulsory. */
    ringed?: boolean;
    picked?: number | null;
    targets?: readonly SquareTarget[];
    /** Squares a chain visits, and the pieces it takes. */
    routes?: readonly (readonly number[])[];
    doomed?: readonly number[];
    taken?: readonly number[];
    moving?: number | null;
    label?: string | undefined;
    /** Pixels across, for the painted wood. */
    detail?: number;
    onsquare?: ((square: number) => void) | undefined;
  }

  let {
    pieces,
    flip = false,
    narrow = false,
    last = [],
    choices = new Map(),
    ringed = false,
    picked = null,
    targets = [],
    routes = [],
    doomed = [],
    taken = [],
    moving = null,
    label = undefined,
    detail = 900,
    onsquare = undefined,
  }: Props = $props();

  const border = $derived(narrow ? 20 : 44);
  const side = $derived(800 + 2 * border);
  const lines = boardLines();
  const centre = (square: number) => {
    const { x, y } = squarePoint(square, flip);
    return { x: x + 50, y: y + 50 };
  };
  const files = [...'abcdefgh'];

  function wood(canvas: HTMLCanvasElement) {
    $effect(() => paintBoard(canvas, 800, border, detail));
  }

  function onkeydown(event: KeyboardEvent, square: number): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onsquare?.(square);
  }
</script>

<span class="checkers">
  <span class="slab">
    <canvas {@attach wood} aria-hidden="true"></canvas>
    <svg
      viewBox="{-border} {-border} {side} {side}"
      role={label ? 'group' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      data-testid={label ? 'checkers-board' : undefined}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html lines}
      {#if !narrow}
        <g fill="#f0d3a4" class="margin" text-anchor="middle">
          {#each files as file, i (file)}
            <text x={(flip ? 7 - i : i) * 100 + 50} y="832">{file}</text>
            <text x="-22" y={(flip ? i : 7 - i) * 100 + 58}>{i + 1}</text>
          {/each}
        </g>
      {/if}
      {#each last as square, i (i)}
        {const { x, y } = $derived(squarePoint(square, flip))}
        <rect
          x={x + 3}
          y={y + 3}
          width="94"
          height="94"
          fill="#5a3215"
          opacity=".26"
        />
      {/each}
      {#if ringed}
        {#each choices.keys() as square (square)}
          {const { x, y } = $derived(squarePoint(square, flip))}
          <rect
            x={x + 5}
            y={y + 5}
            width="90"
            height="90"
            fill="none"
            stroke="#fff6de"
            stroke-width="6"
          />
        {/each}
      {/if}
      {#each routes as route (route.join())}
        <path
          d="M{route
            .map((square) => `${centre(square).x} ${centre(square).y}`)
            .join('L')}"
          fill="none"
          stroke="#fff6de"
          stroke-width="7"
          stroke-linejoin="round"
          stroke-dasharray="2 15"
          stroke-linecap="round"
        />
      {/each}
      {#each inDrawingOrder(pieces, flip, moving) as piece (piece.id)}
        {const choice = $derived(choices.get(piece.square))}
        {const { x, y } = $derived(centre(piece.square))}
        {const king = $derived(piece.kind === piece.kind.toUpperCase())}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <g
          class={[
            'piece',
            {
              can: choice,
              picked: picked === piece.square,
              gone: taken.includes(piece.square),
            },
          ]}
          transform="translate({x} {y})"
          role={choice ? 'button' : undefined}
          tabindex={choice ? 0 : undefined}
          aria-label={choice}
          aria-pressed={choice ? picked === piece.square : undefined}
          data-square={piece.square}
          onclick={choice ? () => onsquare?.(piece.square) : undefined}
          onkeydown={choice
            ? (event) => onkeydown(event, piece.square)
            : undefined}
        >
          <ellipse
            cx={king ? 11 : 7}
            cy={king ? 13 : 9}
            rx="38"
            ry="33"
            fill="#2b1608"
            opacity=".34"
          />
          <g class="body">
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
            {@html discArt(piece.kind)}
          </g>
          {#if choice}
            <rect x="-50" y="-50" width="100" height="100" fill="transparent" />
            {#each [0, 1] as ring (ring)}
              <rect
                class="focus-ring"
                x="-45"
                y="-45"
                width="90"
                height="90"
                rx="6"
              />
            {/each}
          {/if}
        </g>
      {/each}
      {#each doomed as square (square)}
        {const { x, y } = $derived(centre(square))}
        <g
          transform="translate({x} {y - 8})"
          stroke-linecap="round"
          fill="none"
        >
          <path
            d="M-13-13l26 26m0-26l-26 26"
            stroke="#1d0f08"
            stroke-width="13"
          />
          <path
            d="M-13-13l26 26m0-26l-26 26"
            stroke="#fff6de"
            stroke-width="7"
          />
        </g>
      {/each}
      {#each targets as target (target.square)}
        {const { x, y } = $derived(centre(target.square))}
        <g
          role="button"
          tabindex="0"
          aria-label={target.label}
          data-target={target.square}
          transform="translate({x} {y})"
          onclick={() => onsquare?.(target.square)}
          onkeydown={(event) => onkeydown(event, target.square)}
        >
          <rect x="-50" y="-50" width="100" height="100" fill="transparent" />
          <circle r="21" fill="#fff6de" stroke="#3a1f10" stroke-width="5" />
          {#each [0, 1] as ring (ring)}
            <rect class="focus-ring" x="-45" y="-45" width="90" height="90" />
          {/each}
        </g>
      {/each}
    </svg>
  </span>
</span>

<style>
  .checkers {
    display: block;
    container-type: inline-size;
  }
  .slab {
    display: block;
    position: relative;
    aspect-ratio: 1;
    margin-bottom: 1.6cqw;
    border-radius: 1.1cqw;
    /* The edge of the board, then its shadow on the table. */
    box-shadow:
      0 1.6cqw 0 #3a1f10,
      0 3cqw 2.2cqw rgb(40 30 20 / 0.35);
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
    overflow: visible;
  }
  .margin {
    font:
      600 21px Asap,
      sans-serif;
  }
  .piece {
    transition: transform 0.26s ease-in-out;
  }
  .gone {
    opacity: 0;
    transition: opacity 0.2s 0.1s;
  }
  .body {
    transition: translate 0.12s;
  }
  .can:hover .body,
  .picked .body {
    translate: 0 -12px;
  }
</style>
