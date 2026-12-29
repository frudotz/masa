<script lang="ts">
  import {
    cellName,
    chooseAction,
    duty,
    fleet,
    isLegalLayout,
    matchOf,
    placeFleet,
    size,
    targets,
    vessels,
    type FleetAction,
    type FleetEvent,
    type FleetView,
    type Layout,
  } from '@masa/game-fleet';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { innerHeight, innerWidth } from 'svelte/reactivity/window';
  import { shortName, wobble } from '../../art/draw';
  import {
    cellSize,
    pen,
    penLine,
    penStroke,
    shipArt,
  } from '../../art/notebook';
  import Sea from '../../art/Sea.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { pause, Playback } from '../playback.svelte';
  import { randomBelow } from '../random';
  import type { TableProps } from '../types';
  import Placing from './Placing.svelte';
  import { hullsOf, sunkHulls } from './sea';

  type Intent =
    FleetAction | { readonly type: 'place'; readonly layout: Layout };

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    onshown,
  }: TableProps<FleetView, Intent, FleetEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
  const prefix = $props.id();

  /* ---- what happens ---- */

  let stage = $state.raw(untrack(() => view));
  let note = $state('');
  let last = $state.raw<{ owner: number; cell: number } | null>(null);
  let aim = $state<number | null>(null);
  let sending = $state(false);

  async function animate({
    event: { actor, action },
    before,
    after,
  }: {
    event: FleetEvent;
    before: FleetView;
    after: FleetView;
  }): Promise<void> {
    stage = after;
    const owner = after.players.indexOf(actor);
    if (action.type === 'fire') {
      aim = null;
      last = { owner: 1 - owner, cell: action.cell };
      if (owner === seat)
        note = t('fleetAsked', { cell: cellName(action.cell) });
    } else if (action.type === 'answer') {
      const cell = cellName(matchOf(before).shots[1 - owner]!.at(-1)!.cell);
      const mine = 1 - owner === seat;
      const { phase, seats } = duty(matchOf(after));
      const more = phase === 'fire' && seats[0] !== owner;
      const key = {
        miss: mine ? 'fleetMiss' : 'fleetTheirMiss',
        hit: mine ? (more ? 'fleetHitMore' : 'fleetHit') : 'fleetTheirHit',
        sunk: mine ? (more ? 'fleetSunkMore' : 'fleetSunk') : 'fleetTheirSunk',
      } as const;
      playSound(action.claim);
      note = t(key[action.claim], { cell, player: names[1 - owner]! });
      await pause(action.claim === 'sunk' ? 900 : 450);
    }
  }

  // svelte-ignore state_referenced_locally
  const play = new Playback<FleetView, FleetEvent>(view, events, {
    reduce: (now, event) => fleet.reduceView(now, event, 0),
    animate,
    reset: (now) => (stage = now),
    onshown,
  });
  $effect(() => play.sync(view, events));

  const match = $derived(matchOf(stage));
  const now = $derived(duty(match));
  const placing = $derived(now.phase === 'placing');
  const mustPlace = $derived(
    placing && seat !== null && now.seats.includes(seat),
  );
  const mine = $derived(
    seat !== null && now.phase === 'fire' && now.seats[0] === seat,
  );
  const free = $derived(mine && !play.moving && !busy && !sending);
  const open = $derived(free ? targets(match, seat!) : []);

  async function send(intent: Intent): Promise<boolean> {
    sending = true;
    const { ok } = await act(intent);
    sending = false;
    return ok;
  }

  /* An answer and the opening leave no choice, but only this device knows the ships. */
  let tried: FleetView | null = null;
  async function sendForced(intent: Intent): Promise<void> {
    // Without it the match stands still, so a refusal is not the last word.
    for (let i = 0; i < 3 && !(await send(intent)); i++) await pause(1000);
  }
  $effect(() => {
    if (seat === null || !view.own || busy || sending || tried === view) return;
    const { phase, seats } = duty(matchOf(view));
    if ((phase !== 'answer' && phase !== 'opening') || !seats.includes(seat))
      return;
    tried = view;
    const forced = chooseAction(view, view.players[seat]!);
    if (forced) untrack(() => void sendForced(forced));
  });

  /* ---- placing ---- */

  let layout = $state.raw<Layout>(placeFleet(randomBelow));
  let selected = $state<number | null>(null);
  let tool = $state<{ turn: (vessel: number) => void }>();
  const legal = $derived(isLegalLayout(layout));

  /* ---- shooting: a small square is aimed at first ---- */

  const coarse = new MediaQuery('pointer: coarse', false);
  function press(cell: number): void {
    if (!free || !open.includes(cell)) return;
    if ((coarse.current || space.unit < 40) && aim !== cell) aim = cell;
    else void send({ type: 'fire', cell });
  }
  let focused = $state(44);
  /** One square of the sea can be reached with Tab, the arrows go on from there. */
  const stop = $derived(open.includes(focused) ? focused : open[0]);
  function onkeydown(event: KeyboardEvent, cell: number): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (free && open.includes(cell)) void send({ type: 'fire', cell });
      return;
    }
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -size,
      ArrowDown: size,
    }[event.key];
    if (!step) return;
    event.preventDefault();
    for (
      let next = cell + step;
      next >= 0 && next < size * size;
      next += step
    ) {
      if (
        Math.abs(step) === 1 &&
        Math.floor(next / size) !== Math.floor(cell / size)
      )
        return;
      const target = (
        event.currentTarget as Element
      ).parentNode!.querySelector<SVGElement>(`[data-cell="${next}"]`);
      if (target) {
        focused = next;
        target.focus();
        return;
      }
    }
  }

  /* ---- the open notebook, in units of the printed paper: one square is 40 ---- */

  const space = $derived.by(() => {
    const W = innerWidth.current ?? 1280;
    const H = innerHeight.current ?? 800;
    const upright = H > W;
    const unit = upright
      ? Math.min(W / 11.4, H / 23.6)
      : Math.min(W / 24.3, H / 14.4);
    const w = (W / unit) * cellSize;
    const h = (H / unit) * cellSize;
    const scale = unit / cellSize;
    if (upright) {
      const left = (w - 456) / 2;
      const target = { x: left + 44, y: 112 + Math.max(0, (h - 944) / 3) };
      const top = target.y + 474;
      return {
        upright,
        unit,
        w,
        h,
        scale,
        top,
        target,
        own: { x: left + 34, y: top + 86, k: 0.66 },
      };
    }
    const y = (h - 14.4 * cellSize) / 2 + 94;
    return {
      upright,
      unit,
      w,
      h,
      scale,
      top: w / 2,
      target: { x: w / 2 + 46, y },
      own: { x: w / 2 - 440, y, k: 1 },
    };
  });
  /** While the ships are placed, upright screens give the large sea to them. */
  const placingAt = $derived(
    space.upright ? { ...space.target, k: 1 } : space.own,
  );
  const tools = $derived(
    space.upright
      ? {
          x: space.target.x - 10,
          y: space.target.y + 420,
          width: space.w - space.target.x,
        }
      : { x: space.target.x, y: space.target.y - 12, width: 420 },
  );

  /* ---- words ---- */

  const near = $derived(seat ?? 0);
  /** Whether a text on the paper has room, measured in the real handwriting. */
  const ruler = document.createElement('canvas').getContext('2d');
  let fonts = $state(0);
  $effect(() => void document.fonts.ready.then(() => fonts++));
  function roomFor(text: string, size: number, width: number): boolean {
    // Read on purpose: measured again once the handwriting has arrived.
    if (!ruler || fonts < 0) return text.length <= 14;
    ruler.font = `${size}px "Patrick Hand"`;
    return ruler.measureText(text).width <= width;
  }
  /** "Sıra sende" beside a title takes this much. */
  const turnWidth = 132;
  const seaOf = (owner: number) => {
    if (owner === seat) return t('fleetMine');
    const full = t('fleetSea', { player: names[owner]! });
    if (roomFor(full, 36, (space.upright ? 368 : 400) - turnWidth)) return full;
    return seat === null ? shortName(names[owner]!, 14) : t('fleetTheirs');
  };
  const headline = $derived.by(() => {
    if (mustPlace) return t('fleetPlace');
    if (placing)
      return t('fleetWaitPlacing', { player: names[now.seats[0]!]! });
    if (now.phase === 'opening' || now.phase === 'over') return '';
    // The answer belongs to the shot; the turn has not moved on yet.
    const turn = now.phase === 'answer' ? 1 - now.seats[0]! : now.seats[0]!;
    if (turn === seat) return t('turnYou');
    const full = t('turnOf', { player: names[turn]! });
    // It stands beside "Benim denizim".
    if (roomFor(full, 32, space.upright ? 200 : 158)) return full;
    return seat === null ? shortName(names[turn]!, 9) : t('fleetTurnTheirs');
  });
  const line = $derived(
    now.phase === 'opening' || now.phase === 'over'
      ? t('fleetOpening')
      : aim !== null && free
        ? t('fleetAim', { cell: cellName(aim) })
        : note || (mine ? t('fleetBegin') : ''),
  );
  const cells = (owner: number, hit: boolean) =>
    match.shots[1 - owner]!.filter(
      ({ claim }) => claim !== null && (claim !== 'miss') === hit,
    )
      .map(({ cell }) => cellName(cell))
      .join(', ');
  const spoken = (owner: number) => {
    const hits = cells(owner, true);
    const misses = cells(owner, false);
    return [
      hits && t('fleetHits', { cells: hits }),
      misses && t('fleetMisses', { cells: misses }),
    ]
      .filter(Boolean)
      .join(' ');
  };
  const marks = (owner: number) =>
    match.shots[1 - owner]!.map(({ cell, claim }) => ({
      cell,
      hit: claim === null ? null : claim !== 'miss',
    }));

  /** The five lengths of the rival, crossed out as they go down. */
  const afloat = $derived.by(() => {
    const down = sunkHulls(match.shots[near]!).map(({ length }) => length);
    return vessels.map(({ length }, i) => {
      const at = down.indexOf(length);
      if (at >= 0) down.splice(at, 1);
      const random = wobble(60 + i);
      const long = length * cellSize;
      return {
        length,
        gone: at >= 0,
        art:
          shipArt({ at: 0, direction: 'across', length }) +
          (at >= 0
            ? penStroke(
                penLine(random, -6, 30, long + 6, 9, 3) +
                  penLine(random, -4, 12, long + 4, 28, 3),
                pen.red,
                5,
              )
            : ''),
      };
    });
  });
  const ring = 'C38-5 44 36 19 37S-5 6 27 4';
</script>

{#snippet sea(owner: number, x: number, y: number, k: number)}
  <g
    transform="translate({x} {y}) scale({k})"
    role="group"
    aria-label="{seaOf(owner)}. {spoken(owner)}"
    data-testid={owner === near ? 'own-sea' : 'target-sea'}
  >
    <Sea
      seed={5 + owner * 4}
      ships={owner === seat && stage.own ? hullsOf(stage.own.layout) : []}
      shots={marks(owner)}
      sunk={sunkHulls(match.shots[1 - owner]!)}
      last={last?.owner === owner ? last.cell : null}
    />
    {#if owner !== near}
      {#each open as cell (cell)}
        <g
          class={['cell', { aimed: aim === cell }]}
          role="button"
          tabindex={cell === stop ? 0 : -1}
          aria-label={t('fleetFireAt', { cell: cellName(cell) })}
          transform="translate({(cell % size) * cellSize} {Math.floor(
            cell / size,
          ) * cellSize})"
          data-cell={cell}
          onclick={() => press(cell)}
          onkeydown={(event) => onkeydown(event, cell)}
        >
          <rect width="40" height="40" fill="transparent" />
          <path
            class="mark"
            d="M9 5{ring}"
            fill="none"
            stroke={pen.blue}
            stroke-width="3"
            stroke-linecap="round"
          />
          {#each [0, 1] as focus (focus)}
            <rect class="focus-ring" x="1" y="1" width="38" height="38" />
          {/each}
        </g>
      {/each}
    {/if}
  </g>
{/snippet}

{#snippet paper(id: string, x: number, y: number, k: number)}
  <pattern
    id="{prefix}-{id}"
    width={cellSize * k}
    height={cellSize * k}
    patternUnits="userSpaceOnUse"
    {x}
    {y}
  >
    <path
      d="M0 0H{cellSize * k}M0 0V{cellSize * k}"
      stroke="#b4cbe4"
      stroke-width="1.7"
    />
  </pattern>
{/snippet}

<div class="notebook">
  <svg viewBox="0 0 {space.w} {space.h}" data-testid="fleet-board">
    <defs>
      {@render paper('target', space.target.x, space.target.y, 1)}
      {@render paper(
        'own',
        space.own.x,
        space.own.y,
        placing && space.upright ? 1 : space.own.k,
      )}
      <linearGradient
        id="{prefix}-fold"
        x2={space.upright ? 0 : 1}
        y2={space.upright ? 1 : 0}
      >
        <stop stop-color="#33506b" stop-opacity="0" />
        <stop offset=".5" stop-color="#33506b" stop-opacity=".32" />
        <stop offset=".5" stop-color="#33506b" stop-opacity=".13" />
        <stop offset="1" stop-color="#33506b" stop-opacity="0" />
      </linearGradient>
    </defs>
    {#if space.upright}
      <rect
        width={space.w}
        height={placing ? space.h : space.top}
        fill="url(#{prefix}-target)"
      />
      {#if !placing}
        <rect
          y={space.top}
          width={space.w}
          height={Math.max(0, space.h - space.top)}
          fill="url(#{prefix}-own)"
        />
        <rect
          y={space.top - 13}
          width={space.w}
          height="26"
          fill="url(#{prefix}-fold)"
        />
      {/if}
    {:else}
      <rect width={space.top} height={space.h} fill="url(#{prefix}-own)" />
      <rect
        x={space.top}
        width={space.top}
        height={space.h}
        fill="url(#{prefix}-target)"
      />
      <rect
        x={space.top - 22}
        width="44"
        height={space.h}
        fill="url(#{prefix}-fold)"
      />
      <path
        d="M{space.top - 1} {space.h * 0.2}v34m0 {space.h * 0.56 - 34}v34"
        stroke="#8d979f"
        stroke-width="3.5"
        stroke-linecap="round"
      />
    {/if}

    {#if placing}
      <text
        class="title"
        x={placingAt.x + (space.upright ? 30 : 40)}
        y={placingAt.y - (space.upright ? 62 : 45)}
      >
        {mustPlace ? headline : t('fleetMine')}
      </text>
      <g transform="translate({placingAt.x} {placingAt.y})">
        <Sea
          seed={5 + near * 4}
          ships={!mustPlace && stage.own ? hullsOf(stage.own.layout) : []}
        />
        {#if mustPlace}
          <Placing
            bind:this={tool}
            {layout}
            {selected}
            onchange={(next) => (layout = next)}
            onselect={(vessel) => (selected = vessel)}
          />
        {/if}
      </g>
    {:else}
      {const { target, own, upright, top } = $derived(space)}
      <text
        class="title"
        data-testid="target-title"
        x={target.x + (upright ? 32 : 0)}
        y={target.y - (upright ? 62 : 45)}
      >
        {seaOf(1 - near)}
      </text>
      <!-- Over the sea that is being shot at. -->
      <text
        class="turn"
        x={mine || upright ? target.x + 400 : own.x + 400}
        y={mine || !upright ? target.y - (upright ? 62 : 45) : top + 44}
        text-anchor="end"
        data-testid="turn"
      >
        {headline}
      </text>
      {@render sea(1 - near, target.x, target.y, 1)}
      <text
        class="title"
        x={upright ? own.x : own.x + 40}
        y={upright ? top + 44 : own.y - 45}
      >
        {seaOf(near)}
      </text>
      {@render sea(near, own.x, own.y, own.k)}
      <text
        class="line"
        x={upright ? target.x : own.x}
        y={target.y + (upright ? 437 : 440)}
      >
        {line}
      </text>
      <g
        role="img"
        aria-label={t('fleetLeftList', {
          list: afloat
            .filter(({ gone }) => !gone)
            .map(({ length }) => length)
            .join(', '),
        })}
      >
        {#if upright}
          <text class="line" x={own.x + 288} y={own.y + 12}>
            {t('fleetLeft').split(' ')[0]}
          </text>
          <text class="line" x={own.x + 288} y={own.y + 40}>
            {t('fleetLeft').split(' ').slice(1).join(' ')}
          </text>
          {#each afloat as { art }, i (i)}
            <g
              transform="translate({own.x + 288} {own.y +
                54 +
                i * 34}) scale(.6)"
            >
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- pen strokes made of numbers -->
              {@html art}
            </g>
          {/each}
        {:else if aim === null || !free}
          {#each afloat as { art }, i (i)}
            {const before = $derived(
              afloat
                .slice(0, i)
                .reduce((sum, { length }) => sum + length * 19.4 + 17, 0),
            )}
            <g
              transform="translate({target.x + before} {target.y +
                412}) scale(.485)"
            >
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- pen strokes made of numbers -->
              {@html art}
            </g>
          {/each}
          <text class="line" x={target.x} y={target.y + 460}>
            {t('fleetLeft')}
          </text>
        {/if}
      </g>
    {/if}
  </svg>

  {#if mustPlace}
    <div
      class="tools"
      style:left="{tools.x * space.scale}px"
      style:top="{tools.y * space.scale}px"
      style:width="{tools.width * space.scale}px"
      style:font-size="{Math.max(20, 27 * space.scale)}px"
    >
      <p class={{ wrong: !legal }} aria-live="polite" data-testid="fleet-help">
        {legal ? t('fleetPlaceHelp') : t('fleetTouching')}
      </p>
      <p class="sr-only">{t('fleetPlaceKeys')}</p>
      <div class="row">
        <Button
          disabled={selected === null}
          testId="fleet-turn"
          big={space.unit > 45}
          onclick={() => selected !== null && tool?.turn(selected)}
        >
          {t('fleetTurnShip')}
        </Button>
        <Button
          testId="fleet-shuffle"
          big={space.unit > 45}
          onclick={() => {
            layout = placeFleet(randomBelow);
            selected = null;
          }}
        >
          {t('fleetShuffle')}
        </Button>
        <Button
          variant="main"
          disabled={!legal || busy || sending}
          testId="fleet-ready"
          big={space.unit > 45}
          onclick={() => send({ type: 'place', layout })}
        >
          {t('fleetReady')}
        </Button>
      </div>
    </div>
  {:else if placing}
    <div
      class="tools"
      style:left="{tools.x * space.scale}px"
      style:top="{tools.y * space.scale}px"
      style:width="{tools.width * space.scale}px"
      style:font-size="{Math.max(20, 27 * space.scale)}px"
    >
      <p role="status" data-testid="turn">{headline}</p>
    </div>
  {:else if aim !== null && free}
    <div
      class="fire"
      style:right="{(space.w - space.target.x - 400) * space.scale}px"
      style:top="{(space.target.y + 407) * space.scale}px"
    >
      <Button
        variant="main"
        testId="fleet-fire"
        onclick={() => aim !== null && send({ type: 'fire', cell: aim })}
      >
        {t('fleetFire')}
      </Button>
    </div>
  {/if}
  {#if seat !== null && !placing && !stage.own}
    <p class="lost" role="status">{t('fleetLostLayout')}</p>
  {/if}
  <p class="sr-only" aria-live="polite">{line} {headline}</p>
</div>

<style>
  .notebook {
    position: relative;
    height: 100dvh;
    overflow: clip;
    color: #1c3f94;
  }
  svg {
    display: block;
    width: 100%;
    height: 100%;
    font-family: var(--hand);
  }
  .title {
    font-size: 36px;
    fill: #1c3f94;
  }
  .turn {
    font-size: 32px;
    fill: #b5201a;
  }
  .line {
    font-size: 27px;
    fill: #1c3f94;
  }
  .cell {
    cursor: pointer;
  }
  .mark {
    opacity: 0;
  }
  .aimed .mark {
    opacity: 1;
    stroke: #b5201a;
    stroke-width: 4;
  }
  @media (hover: hover) {
    .cell:hover .mark {
      opacity: 1;
    }
  }
  .tools {
    position: absolute;
    font-family: var(--hand);
    line-height: 1.25;
  }
  .wrong {
    color: #b5201a;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 14px;
  }
  .fire {
    position: absolute;
  }
  .lost {
    position: absolute;
    right: 0;
    bottom: 8px;
    left: 0;
    font-weight: 600;
    text-align: center;
  }
</style>
