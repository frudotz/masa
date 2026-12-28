<script lang="ts">
  import {
    cellName,
    isLegalLayout,
    size,
    vessels,
    type Layout,
  } from '@masa/game-fleet';
  import type { MessageKey } from '@masa/i18n';
  import { cellSize, pen, shipArt } from '../../art/notebook';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { hullsOf, put } from './sea';

  interface Props {
    layout: Layout;
    selected: number | null;
    onchange: (layout: Layout) => void;
    onselect: (vessel: number | null) => void;
  }

  let { layout, selected, onchange, onselect }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  let sea: SVGGElement;
  let moved = $state<number | null>(null);
  let drag: { vessel: number; dx: number; dy: number } | null = null;
  let dragged = false;

  const hulls = $derived(hullsOf(layout));
  const legal = $derived(isLegalLayout(layout));

  function cellAt(event: MouseEvent): { column: number; row: number } {
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      sea.getScreenCTM()!.inverse(),
    );
    return {
      column: Math.floor(at.x / cellSize),
      row: Math.floor(at.y / cellSize),
    };
  }
  function move(vessel: number, column: number, row: number): void {
    moved = vessel;
    onchange(put(layout, vessel, column, row));
  }
  export function turn(vessel: number): void {
    const { at, direction } = layout[vessel]!;
    moved = vessel;
    onchange(
      put(
        layout,
        vessel,
        at % size,
        Math.floor(at / size),
        direction === 'across' ? 'down' : 'across',
      ),
    );
  }

  function pickUp(event: PointerEvent, vessel: number): void {
    const { at } = layout[vessel]!;
    const { column, row } = cellAt(event);
    drag = {
      vessel,
      dx: column - (at % size),
      dy: row - Math.floor(at / size),
    };
    dragged = false;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
  }
  function carry(event: PointerEvent): void {
    if (!drag) return;
    const { column, row } = cellAt(event);
    const next = put(layout, drag.vessel, column - drag.dx, row - drag.dy);
    if (next[drag.vessel]!.at === layout[drag.vessel]!.at) return;
    dragged = true;
    moved = drag.vessel;
    onselect(drag.vessel);
    onchange(next);
  }
  function press(vessel: number): void {
    if (dragged) dragged = false;
    else if (selected === vessel) turn(vessel);
    else onselect(vessel);
  }
  function onkeydown(event: KeyboardEvent, vessel: number): void {
    const step = (
      {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      } as const
    )[event.key];
    if (step) {
      const { at } = layout[vessel]!;
      onselect(vessel);
      move(vessel, (at % size) + step[0], Math.floor(at / size) + step[1]);
    } else if (event.key === 'Enter' || event.key === ' ') press(vessel);
    else return;
    event.preventDefault();
  }
</script>

<g bind:this={sea}>
  <!-- An empty square takes the selected ship. Keyboards move it with the arrow keys instead. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <rect
    width="400"
    height="400"
    fill="transparent"
    class={{ waiting: selected !== null }}
    data-testid="placing-sea"
    onclick={(event) => {
      const { column, row } = cellAt(event);
      if (selected !== null) move(selected, column, row);
    }}
  />
  {#each hulls as hull, vessel (vessel)}
    {const across = $derived(hull.direction === 'across')}
    {const x = $derived((hull.at % size) * cellSize)}
    {const y = $derived(Math.floor(hull.at / size) * cellSize)}
    {const long = $derived(vessels[vessel]!.length * cellSize)}
    {const width = $derived(across ? long : cellSize)}
    {const height = $derived(across ? cellSize : long)}
    <g
      class="ship"
      role="button"
      tabindex="0"
      aria-pressed={selected === vessel}
      aria-label={t('fleetShip', {
        length: hull.length,
        cell: cellName(hull.at),
        direction: t(across ? 'fleetAcross' : 'fleetDown'),
      })}
      data-testid="ship-{vessel}"
      onpointerdown={(event) => pickUp(event, vessel)}
      onpointermove={carry}
      onpointerup={() => (drag = null)}
      onpointercancel={() => (drag = null)}
      onclick={() => press(vessel)}
      onkeydown={(event) => onkeydown(event, vessel)}
    >
      <rect
        {x}
        {y}
        {width}
        {height}
        fill={selected === vessel ? '#ffe14d' : '#fdfdfb'}
        fill-opacity=".8"
      />
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- pen strokes made of numbers -->
      {@html shipArt(hull, !legal && moved === vessel ? pen.red : pen.blue)}
      {#each [0, 1] as ring (ring)}
        <rect
          class="focus-ring"
          x={x - 3}
          y={y - 3}
          width={width + 6}
          height={height + 6}
        />
      {/each}
    </g>
  {/each}
</g>

<style>
  .ship {
    cursor: grab;
    touch-action: none;
  }
  .waiting {
    cursor: pointer;
  }
</style>
