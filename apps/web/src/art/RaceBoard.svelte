<script lang="ts">
  import { shortName } from './draw';
  import {
    pawnArt,
    raceBoardArt,
    raceColours,
    racePoint,
    raceViewBox,
    yardBox,
  } from './race';

  export interface Pawn {
    readonly id: string;
    /** Corner of the rules, 0 to 3. */
    readonly corner: number;
    readonly progress: number;
    /** Hole in the yard. */
    readonly place: number;
  }
  export interface Target {
    readonly corner: number;
    readonly progress: number;
    readonly hit: boolean;
  }

  interface Props {
    pawns: readonly Pawn[];
    /** Corner drawn at the bottom left. */
    bottom?: number;
    /** By corner. */
    names?: readonly (string | undefined)[];
    turn?: number | null;
    /** Pawns that can be moved now, with what the move does. */
    choices?: ReadonlyMap<string, string>;
    targets?: readonly Target[];
    /** The pawn on its way, drawn above the others. */
    moving?: string | null;
    /** Between two cells the pawn is in the air. */
    lifted?: boolean;
    /** Winner's pawns hop once the match is over. */
    cheer?: number | null;
    label?: string | undefined;
    onpick?: ((id: string) => void) | undefined;
  }

  let {
    pawns,
    bottom = 0,
    names = [],
    turn = null,
    choices = new Map(),
    targets = [],
    moving = null,
    lifted = false,
    cheer = null,
    label = undefined,
    onpick = undefined,
  }: Props = $props();

  const slotOf = (corner: number) => (corner - bottom + 4) % 4;
  const printed = $derived(raceBoardArt(bottom));
  const placed = $derived.by(() => {
    const positions = pawns.map((pawn) => ({
      ...pawn,
      ...racePoint(slotOf(pawn.corner), pawn.progress, pawn.place),
    }));
    return positions
      .map((pawn) => {
        const mate = positions.find(
          (other) =>
            other.id !== pawn.id &&
            other.corner === pawn.corner &&
            other.progress === pawn.progress &&
            other.x === pawn.x &&
            other.y === pawn.y,
        );
        if (!mate) return { ...pawn, stacked: false, left: false };
        const left = pawn.place < mate.place;
        return { ...pawn, x: pawn.x + (left ? -24 : 24), stacked: true, left };
      })
      .sort(
        (a, b) =>
          Number(a.id === moving) - Number(b.id === moving) ||
          a.y - b.y ||
          a.x - b.x,
      );
  });

  function onkeydown(event: KeyboardEvent, id: string): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onpick?.(id);
  }
</script>

<svg
  class="race"
  viewBox={raceViewBox}
  role={label ? 'group' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  data-testid={label ? 'race-board' : undefined}
>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
  {@html printed}
  {#each names as name, corner (corner)}
    {const box = $derived(yardBox(slotOf(corner)))}
    {#if name}
      {#if turn === corner}
        <rect
          x={box.x + 20}
          y={box.y + 20}
          width="345"
          height="345"
          rx="30"
          fill="none"
          stroke={raceColours[corner]!.print}
          stroke-width="8"
        />
      {/if}
      <text
        x={box.x + 192}
        y={box.y + 341}
        text-anchor="middle"
        fill={raceColours[corner]!.print}
        font-size={name.length > 9 ? 48 : 62}
      >
        {shortName(name)}
      </text>
    {/if}
  {/each}
  {#each targets as target (`${target.corner} ${target.progress}`)}
    {const point = $derived(
      racePoint(slotOf(target.corner), target.progress, 0),
    )}
    <g transform="translate({point.x} {point.y})">
      {#if target.hit}
        <circle r="49" fill="none" stroke="#16211f" stroke-width="15" />
        <circle
          r="49"
          fill="none"
          stroke="#fff"
          stroke-width="7"
          stroke-dasharray="26 12.5"
        />
      {:else}
        <circle
          r="17"
          fill={raceColours[target.corner]!.fill}
          stroke="#16211f"
          stroke-width="4"
        />
      {/if}
    </g>
  {/each}
  {#each placed as pawn (pawn.id)}
    {const choice = $derived(choices.get(pawn.id))}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <g
      class={[
        'pawn',
        {
          can: choice,
          up: lifted && moving === pawn.id,
          home: pawn.progress === 0,
          cheer: cheer === pawn.corner,
        },
      ]}
      transform="translate({pawn.x} {pawn.y + 14})"
      role={choice ? 'button' : undefined}
      tabindex={choice ? 0 : undefined}
      aria-label={choice}
      data-pawn={pawn.id}
      data-progress={pawn.progress}
      data-stacked={pawn.stacked ? 'true' : undefined}
      onclick={choice ? () => onpick?.(pawn.id) : undefined}
      onkeydown={choice ? (event) => onkeydown(event, pawn.id) : undefined}
    >
      {#if choice}
        <circle
          cy="-14"
          r={pawn.stacked ? 22 : 47}
          fill="none"
          stroke="#16211f"
          stroke-width="17"
        />
        <circle
          cy="-14"
          r={pawn.stacked ? 22 : 47}
          fill="none"
          stroke="#fff"
          stroke-width="9"
        />
      {/if}
      <g transform="scale({pawn.stacked ? 0.67 : 1.1})">
        <ellipse cx="7" cy="3" rx="33" ry="14" fill="#1b1510" opacity=".28" /><g
          class="body"
        >
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
          {@html pawnArt(pawn.corner)}
        </g>
      </g>
      {#if choice}
        <!-- Two pawns on one cell share the area a single pawn gets. -->
        <rect
          x={pawn.stacked ? (pawn.left ? -38 : -24) : -62}
          y="-102"
          width={pawn.stacked ? 62 : 124}
          height="136"
          fill="transparent"
        />
        {#each [0, 1] as ring (ring)}
          <rect
            class="focus-ring"
            x={pawn.stacked ? -22 : -50}
            y={pawn.stacked ? -69 : -100}
            width={pawn.stacked ? 44 : 100}
            height={pawn.stacked ? 94 : 132}
            rx="14"
          />
        {/each}
      {/if}
    </g>
  {/each}
</svg>

<style>
  .race {
    width: 100%;
    height: auto;
    overflow: visible;
  }
  text {
    font-family: Asap, sans-serif;
    font-weight: 800;
    font-stretch: 88%;
  }
  .pawn {
    transition: transform 0.16s linear;
  }
  .pawn.home {
    transition: transform 0.5s cubic-bezier(0.3, 0, 0.3, 1);
  }
  .body {
    transition: translate 0.16s;
  }
  .can .body {
    translate: 0 -11px;
  }
  .can:hover .body {
    translate: 0 -20px;
  }
  .up .body {
    translate: 0 -24px;
  }
  .cheer .body {
    animation: hop 0.5s ease-out 3;
  }
  @keyframes hop {
    40% {
      translate: 0 -34px;
    }
  }
</style>
