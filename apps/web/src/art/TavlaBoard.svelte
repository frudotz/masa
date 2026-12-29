<script module lang="ts">
  import type { Place, Side } from './tavla';

  /** A point, or one side of the bar or of the troughs, as people press it or hear it read. */
  export interface Spot {
    readonly at: Place;
    readonly seat: Side | null;
    readonly label: string;
    /** A checker can be taken from here now. */
    readonly source: boolean;
  }
  export interface Mark {
    readonly at: Place;
    readonly label: string;
    /** Needs more than one die. */
    readonly far: boolean;
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    area,
    boardArt,
    checkerArt,
    checkerPoint,
    edgeArt,
    inBox,
    inlays,
    lying,
    ownPoint,
    printOn,
    standing,
    type Checker,
  } from './tavla';
  import { paintTavla } from './wood';

  interface Props {
    checkers: readonly Checker[];
    /** Seats the second player at the bottom. */
    flip?: boolean;
    upright?: boolean;
    label?: string | undefined;
    spots?: readonly Spot[];
    /** Whose checkers are moved now. */
    mover?: Side;
    picked?: Place | null;
    targets?: readonly Mark[];
    /** Points with a checker that the shown ways would hit. */
    doomed?: readonly number[];
    /** Closed points that a blocked roll would have needed. */
    barred?: readonly number[];
    /** Pixels across, for the painted wood. */
    detail?: number;
    dice?: Snippet | undefined;
    onspot?: ((at: Place) => void) | undefined;
    /** Picks up by dragging; dropping on a target presses it, anywhere else puts it back. */
    onlift?: ((at: Place | null) => void) | undefined;
  }

  let {
    checkers,
    flip = false,
    upright = false,
    label = undefined,
    spots = [],
    mover = 0,
    picked = null,
    targets = [],
    doomed = [],
    barred = [],
    detail = 1300,
    dice = undefined,
    onspot = undefined,
    onlift = undefined,
  }: Props = $props();

  const shape = $derived(upright ? standing : lying);
  const lines = $derived(boardArt(shape));
  const near = $derived<Side>(flip ? 1 : 0);

  const keyOf = (seat: Side, at: Place) => `${seat}${at}`;
  const sizes = $derived.by(() => {
    const count: Record<string, number> = {};
    for (const { seat, at, n } of checkers) {
      const key = keyOf(seat, at);
      count[key] = Math.max(count[key] ?? 0, n + 1);
    }
    return count;
  });
  const sizeOf = (seat: Side, at: Place) => sizes[keyOf(seat, at)] ?? 0;
  const drawn = $derived([...checkers].sort((a, b) => a.z - b.z));

  /** The outermost checker of the mover on a place. */
  const outer = (at: Place) => {
    const size = sizeOf(mover, at);
    return checkerPoint(shape, { at, seat: mover, n: size - 1 }, size, flip);
  };
  /** Where a checker would come to lie; on a hit, where the hit one lies. */
  const landing = (at: Place) => {
    const size = sizeOf(mover, at);
    return checkerPoint(shape, { at, seat: mover, n: size }, size + 1, flip);
  };

  /* Dragging. A press that hardly moves stays a press. */
  let svg: SVGSVGElement;
  let hold: { at: Place; x: number; y: number; id: number } | null = null;
  let drag = $state.raw<{ at: Place; x: number; y: number } | null>(null);
  let dragged = false;

  function unit(event: PointerEvent): { x: number; y: number } {
    const box = svg.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * shape.width,
      y: ((event.clientY - box.top) / box.height) * shape.height,
    };
  }
  function ondown(event: PointerEvent, spot: Spot): void {
    dragged = false;
    if (!spot.source || event.button !== 0 || !onlift) return;
    hold = {
      at: spot.at,
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
    };
  }
  function onmove(event: PointerEvent): void {
    if (!hold || event.pointerId !== hold.id) return;
    // Let go outside the board before it became a drag.
    if (event.buttons === 0) {
      onup(event);
      return;
    }
    if (!drag) {
      if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) < 7)
        return;
      svg.setPointerCapture(hold.id);
      onlift?.(hold.at);
    }
    drag = { at: hold.at, ...unit(event) };
  }
  function onup(event: PointerEvent): void {
    if (hold && event.pointerId !== hold.id) return;
    hold = null;
    if (!drag) return;
    const { x, y } = unit(event);
    const found =
      event.type === 'pointerup'
        ? targets.find(({ at }) => {
            const box = area(shape, at, mover === near, flip);
            return inBox(box, x, y);
          })
        : undefined;
    drag = null;
    dragged = true;
    if (found) onspot?.(found.at);
    else onlift?.(null);
  }
  function press(at: Place): void {
    // The click that ends a drag has already done its work.
    if (!dragged) onspot?.(at);
    dragged = false;
  }
  function onkeydown(event: KeyboardEvent, at: Place): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onspot?.(at);
  }

  function wood(canvas: HTMLCanvasElement) {
    $effect(() => paintTavla(canvas, shape, detail));
  }
</script>

{#snippet cross(x: number, y: number)}
  <g transform="translate({x} {y})" stroke-linecap="round" fill="none">
    <path d="M-15-15l30 30m0-30l-30 30" stroke="#1d0f08" stroke-width="15" />
    <path d="M-15-15l30 30m0-30l-30 30" stroke="#fff6de" stroke-width="8" />
  </g>
{/snippet}

<span class="tavla">
  <span class="slab" style:aspect-ratio="{shape.width} / {shape.height}">
    <canvas {@attach wood} aria-hidden="true"></canvas>
    <svg
      bind:this={svg}
      viewBox="0 0 {shape.width} {shape.height}"
      role={label ? 'group' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      data-testid={label ? 'tavla-board' : undefined}
      onpointermove={onmove}
      onpointerup={onup}
      onpointercancel={onup}
    >
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html lines}
      {#each barred as at (at)}
        {const { x, base, tip } = $derived(
          inlays(shape)[ownPoint(at, flip) - 1]!,
        )}
        <path
          d="M{x + 5} {base}L{x + 50} {tip}L{x + 95} {base}z"
          fill="none"
          stroke="#fff6de"
          stroke-width="10"
          stroke-linejoin="round"
        />
      {/each}
      {#each drawn as { id, seat, at, n } (id)}
        {const size = $derived(sizeOf(seat, at))}
        {const held = $derived(
          seat === mover && at === picked && n === size - 1,
        )}
        {const inHand = $derived(held && drag !== null)}
        {const { x, y } = $derived(
          inHand ? drag! : checkerPoint(shape, { at, seat, n }, size, flip),
        )}
        <g
          class={['checker', { held, inHand }]}
          transform="translate({x} {y})"
          data-checker={at}
        >
          {#if at === 'off'}
            <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
            {@html edgeArt(seat, upright)}
          {:else}
            <circle
              cx={held ? 11 : 6}
              cy={held ? 16 : 9}
              r="45"
              fill="#1f0f05"
              opacity=".36"
            />
            <g class="body">
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
              {@html checkerArt(seat)}
              {#if n === size - 1 && size > 5}
                <text
                  y={upright ? 14 : 9}
                  class="count"
                  font-size={upright ? 50 : 36}
                  fill={printOn(seat)}
                >
                  {size}
                </text>
              {/if}
              {#if held}
                <circle cy="-3" r="48" class="ring" />
              {/if}
            </g>
          {/if}
        </g>
      {/each}
      {#each [0, 1] as const as seat (seat)}
        {const size = $derived(sizeOf(seat, 'off'))}
        {#if size > 0 && label}
          {const box = $derived(shape.troughs[seat === near ? 1 : 0])}
          <text
            class="count"
            fill="#f0d3a4"
            font-size={upright ? 50 : 34}
            x={upright ? box.x + 40 : box.x + box.w / 2}
            y={upright
              ? box.y + box.h / 2 + 17
              : seat === near
                ? box.y + 34
                : box.y + box.h - 12}
          >
            {size}
          </text>
        {/if}
      {/each}
      {#if picked === null && !drag}
        {#each spots.filter(({ source }) => source) as { at } (at)}
          {const { x, y } = $derived(outer(at))}
          <circle cx={x} cy={y - 3} r="48" class="ring" />
        {/each}
      {/if}
      {#each doomed as at (at)}
        {const { x, y } = $derived(landing(at))}
        {@render cross(x, y - 3)}
      {/each}
      {#each targets as { at, far } (at)}
        {const { x, y } = $derived(landing(at))}
        {#if at === 'off'}
          {const box = $derived(shape.troughs[mover === near ? 1 : 0])}
          <rect
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            rx="8"
            fill="none"
            stroke="#fff6de"
            stroke-width="8"
          />
        {/if}
        {#if typeof at !== 'number' || !doomed.includes(at)}
          <circle
            cx={x}
            cy={y}
            r={far ? 15 : 23}
            fill="#fff6de"
            stroke="#3a1f10"
            stroke-width="5"
          />
        {/if}
      {/each}
      {#each spots as spot (`${spot.at}${spot.seat}`)}
        {const box = $derived(area(shape, spot.at, spot.seat === near, flip))}
        {const target = $derived(
          spot.seat === null || spot.seat === mover
            ? targets.find(({ at }) => at === spot.at)
            : undefined,
        )}
        {const pressable = $derived(!!target || spot.source)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <g
          role={pressable ? 'button' : 'img'}
          tabindex={pressable ? 0 : undefined}
          aria-label={target?.label ?? spot.label}
          aria-pressed={!target && spot.source ? picked === spot.at : undefined}
          data-target={target ? spot.at : undefined}
          data-from={!target && spot.source ? spot.at : undefined}
          onpointerdown={(event) => ondown(event, spot)}
          onclick={pressable ? () => press(spot.at) : undefined}
          onkeydown={pressable
            ? (event) => onkeydown(event, spot.at)
            : undefined}
        >
          <rect
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            fill="transparent"
          />
          {#if pressable}
            {#each [0, 1] as ring (ring)}
              <rect
                class="focus-ring"
                x={box.x + 5}
                y={box.y + 5}
                width={box.w - 10}
                height={box.h - 10}
                rx="8"
              />
            {/each}
          {/if}
        </g>
      {/each}
    </svg>
    {@render dice?.()}
  </span>
</span>

<style>
  .tavla {
    display: block;
    container-type: inline-size;
  }
  .slab {
    display: block;
    position: relative;
    margin-bottom: 1.3cqw;
    border-radius: 0.9cqw;
    /* The edge of the box, then its shadow on the table. */
    box-shadow:
      0 1.3cqw 0 #3a1f10,
      0 2.5cqw 2cqw rgb(25 30 35 / 0.38);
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
    user-select: none;
    -webkit-user-select: none;
  }
  [data-from],
  [data-target] {
    touch-action: none;
  }
  .checker {
    transition: transform 0.24s ease-in-out;
  }
  .inHand {
    transition: none;
  }
  .ring {
    fill: none;
    stroke: #ffe9b0;
    stroke-width: 7;
  }
  .body {
    transition: translate 0.12s;
  }
  .held .body {
    translate: 0 -11px;
  }
  .count {
    font-family: Asap, sans-serif;
    font-weight: 800;
    font-stretch: 88%;
    text-anchor: middle;
  }
</style>
