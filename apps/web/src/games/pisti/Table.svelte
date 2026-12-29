<script lang="ts">
  import {
    faceUpPiles,
    pisti,
    sideOf,
    type PistiAction,
    type PistiView,
    type PistiViewEvent,
  } from '@masa/game-pisti';
  import type { MessageKey } from '@masa/i18n';
  import { tick, untrack } from 'svelte';
  import { innerHeight, innerWidth } from 'svelte/reactivity/window';
  import { shortName } from '../../art/draw';
  import { packHeight } from '../../art/pack';
  import PackCard from '../../art/PackCard.svelte';
  import PackFan from '../../art/PackFan.svelte';
  import Towel from '../../art/Towel.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import HandResult from './HandResult.svelte';
  import Heap from './Heap.svelte';
  import { cardName, faceOf, scatter, sideNames, sidesFor } from './names';
  import Sheet from './Sheet.svelte';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<PistiView, PistiAction, PistiViewEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  /* ---- where things lie ---- */

  const space = $derived.by(() => {
    const W = innerWidth.current ?? 1280;
    const H = innerHeight.current ?? 800;
    const upright = H > W;
    const hand = upright
      ? Math.min((W - 40) / 4, 0.15 * H, 170)
      : Math.min(Math.max(68, 0.172 * H), 170);
    const small = upright
      ? Math.min(0.142 * W, 0.075 * H, 96)
      : Math.min(Math.max(42, 0.1 * H), 100);
    // What the middle has left between the player opposite and the own hand.
    const middle = upright
      ? H - hand * packHeight - (H < 640 ? 200 : 240)
      : H - hand * packHeight - (H < 480 ? 104 : 200);
    const pile = Math.min(
      middle / (packHeight * 1.36),
      upright ? 0.29 * W : 0.2 * H,
      200,
    );
    return {
      W,
      H,
      upright,
      hand,
      small,
      pile,
      towel: W < 760 || H < 500 ? 0.6 : 1,
    };
  });

  /* ---- what lies there ---- */

  /** Gone when somebody leaves the table in the middle of a move. */
  let root: HTMLElement | undefined;
  let stage = $state.raw(untrack(() => view));
  /** The pile, bottom first. A negative number is a card that nobody has seen. */
  type Lying = {
    readonly card: number;
    /** The way it comes from, when it is thrown before our eyes. */
    readonly from?: string;
    readonly slam?: boolean;
  };
  let pile = $state.raw<readonly Lying[]>(untrack(() => pileOf(view)));
  /** The way to the heap of the side that has captured. */
  let swept = $state<string | null>(null);
  let called = $state(false);
  let note = $state('');
  /** The three cards from under the pile, open on the table for a moment. */
  let peek = $state(false);
  /** Counts the deals, so that dealt cards slide in once. */
  let dealt = $state(0);
  let sending = $state(false);
  /** A card in the hand of the player, off its place. */
  let held = $state.raw<{
    readonly card: number;
    readonly x: number;
    readonly y: number;
    readonly loose: boolean;
  } | null>(null);

  function pileOf({ table }: PistiView): Lying[] {
    if (table.pileSize === 0) return [];
    const { pile: open, centre } = faceUpPiles(table);
    const under = centre === null ? [-1, -2, -3] : [];
    return [...under, ...open].map((card) => ({ card }));
  }

  const me = $derived(seat ?? 0);
  const count = $derived(names.length);
  const sides = $derived(sidesFor(seat));
  const titles = $derived(sideNames(t, names, seat, shared));

  const boxOf = (selector: string) =>
    root?.querySelector(selector)?.getBoundingClientRect();
  /** From the middle of one thing to the middle of another, as a CSS translation. */
  function way(from: string, to: string): string | null {
    const a = boxOf(from);
    const b = boxOf(to);
    if (!a || !b || $preferences.reducedMotion) return null;
    return `${a.x + a.width / 2 - b.x - b.width / 2}px ${a.y + a.height / 2 - b.y - b.height / 2}px`;
  }

  async function sweep(side: number): Promise<void> {
    swept = way(`[data-heap="${side}"]`, '[data-pile]');
    playSound('deal');
    playSound('card', 0.22);
    if (swept) await pause(430);
    pile = [];
    swept = null;
  }

  async function animate({
    event,
    before,
    after,
  }: {
    event: PistiViewEvent;
    before: PistiView;
    after: PistiView;
  }): Promise<void> {
    const { action, actor } = event;
    const player = names[actor]!;
    peek = false;
    if (action.type === 'deal') {
      note = t('okeyDealt', { hand: after.table.hand });
      for (let i = 0; i < 4; i++) playSound('deal', i * 0.07);
      stage = after;
      pile = pileOf(after);
      dealt++;
      return pause(450);
    }
    if (action.type === 'resign') {
      note = t('okeyResigned', { player });
      stage = after;
      return pause(500);
    }

    const { card } = action;
    const name = cardName(t, card);
    const own = actor === seat && before.hand.includes(card);
    const from = way(
      own ? `[data-card="${card}"]` : `[data-place="${actor}"]`,
      '[data-pile]',
    );
    const down = before.table.sizes.map(
      (size, i) => size - Number(i === actor),
    );
    // Also at the end of a hand, when the last pile has found its owner already.
    const isCapture =
      faceUpPiles({ ...after.table, phase: 'playing' }).pile.length === 0;
    const you = own && !shared;
    note = event.pisti
      ? t(you ? 'pistiMadeYou' : 'pistiMade', {
          player,
          card: name,
          points: event.pisti,
        })
      : isCapture
        ? t(you ? 'pistiTookYou' : 'pistiTook', {
            player,
            card: name,
            count: before.table.pileSize,
          })
        : t(you ? 'pistiPlayedYou' : 'cardsPlayed', { player, card: name });
    // The card lies on the pile first; nothing else has changed yet.
    stage = {
      ...before,
      hand: before.hand.filter((id) => id !== card),
      table: { ...before.table, sizes: down },
    };
    held = null;
    pile = [...pile, { card, slam: event.pisti > 0, ...(from && { from }) }];
    playSound('card', from ? 0.16 : 0);
    if (event.pisti) {
      playSound('knuckles', 0.24);
      await pause(from ? 230 : 0);
      called = true;
      await pause(1250);
      called = false;
    } else await pause(isCapture ? 720 : own ? 260 : 520);

    if (isCapture) {
      const first = before.known.length === 0 && after.known.length > 0;
      const { faceUp } = after.table;
      await sweep(sideOf(actor));
      const { capturedCounts, pistiCards } = after.table;
      stage = {
        ...stage,
        known: after.known,
        table: { ...stage.table, capturedCounts, pistiCards, faceUp },
      };
      if (first) {
        peek = true;
        note = t('pistiCentre', {
          cards: after.known.map((id) => cardName(t, id)).join(', '),
        });
        await pause(1900);
        peek = false;
      }
    } else if (after.table.result && after.table.lastCaptor !== null) {
      note = t('pistiLast', { count: pile.length });
      await pause(700);
      await sweep(after.table.lastCaptor);
    }
    if (after.table.result) await pause(550);
    else if (event.hand !== null) {
      await pause(250);
      note = t('pistiBatch');
      for (let i = 0; i < 4; i++) playSound('deal', i * 0.07);
      dealt++;
      stage = after;
      return pause(420);
    }
    stage = after;
  }
  // svelte-ignore state_referenced_locally
  const play = new Playback<PistiView, PistiViewEvent>(view, events, {
    reduce: (now, event) => pisti.reduceView(now, event, 0),
    animate,
    reset(now) {
      stage = now;
      pile = pileOf(now);
      swept = null;
      called = false;
      held = null;
      peek = false;
    },
    onshown,
  });
  $effect(() => play.sync(view, events));

  /* ---- what can be done ---- */

  const table = $derived(stage.table);
  const over = $derived(table.result !== null);
  const mine = $derived(
    seat !== null && !over && !table.end && table.turn === seat,
  );
  const free = $derived(
    mine && !play.moving && !busy && !sending && stage.hand.length > 0,
  );

  async function send(action: PistiAction): Promise<void> {
    if (sending) return;
    sending = true;
    const { ok } = await act(action);
    sending = false;
    if (!ok) held = null;
  }
  function throwCard(card: number, x = 0, y = -0.12 * space.hand): void {
    if (!free) return;
    peek = false;
    // It stays lifted until the move is accepted.
    held = { card, x, y, loose: false };
    void send({ type: 'play', card });
  }

  /* ---- hands on the cards ---- */

  let grip: { id: number; card: number; x: number; y: number } | null = null;
  let dragged = false;
  function grab(event: PointerEvent, card: number): void {
    dragged = false;
    if (event.button !== 0 || grip || !free) return;
    grip = { id: event.pointerId, card, x: event.clientX, y: event.clientY };
  }
  function onpointermove(event: PointerEvent): void {
    if (event.pointerId !== grip?.id) return;
    const x = event.clientX - grip.x;
    const y = event.clientY - grip.y;
    if (!dragged && Math.hypot(x, y) < 7) return;
    dragged = true;
    held = { card: grip.card, x, y, loose: true };
  }
  function onpointerup(event: PointerEvent): void {
    if (event.pointerId !== grip?.id) return;
    const { card } = grip;
    grip = null;
    if (!dragged || !held) return;
    // Far enough towards the middle is thrown; anything else goes back.
    const { x, y } = held;
    if (event.type === 'pointerup' && y < -0.45 * space.hand && free)
      throwCard(card, x, y);
    else held = null;
  }
  function press(card: number): void {
    // The click that ends a drag has already done its work.
    if (!dragged) throwCard(card);
    dragged = false;
  }
  function onkeydown(event: KeyboardEvent, index: number): void {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (by === undefined) return;
    event.preventDefault();
    const all = root?.querySelectorAll<HTMLElement>('[data-card]');
    all?.[(index + by + all.length) % all.length]?.focus();
  }

  $effect(() => {
    const goal = free ? '[data-card]' : over ? '.next button' : null;
    if (goal) void tick().then(() => offerFocus(root, goal));
  });

  /* ---- words ---- */

  const headline = $derived(
    over || table.end || (play.moving && mine && !shared)
      ? ''
      : mine && !shared
        ? t('turnYou')
        : t('turnOf', { player: names[table.turn]! }),
  );
  const line = $derived(note || (free ? t('pistiThrowOne') : ''));
  const top = $derived(pile.at(-1)?.card ?? null);
  const middleLabel = $derived(
    top === null || top < 0
      ? t('pistiPileEmpty')
      : t('pistiPile', { card: cardName(t, top), count: pile.length }),
  );
  const heapLabel = (side: number) => {
    const pistis = table.pistiCards[side]!;
    return t(pistis.length ? 'pistiHeapPisti' : 'pistiHeap', {
      side: titles[side]!,
      count: table.capturedCounts[side]!,
      cards: pistis.map((card) => cardName(t, card)).join(', '),
    });
  };
  /* The next player sits to the right, as at a real table. */
  const rivals = $derived(
    count === 2
      ? [{ place: 'far', owner: (me + 1) % 2 } as const]
      : (['right', 'far', 'left'] as const).map((place, i) => ({
          place,
          owner: (me + i + 1) % 4,
        })),
  );
  /** From the middle of the hand, for the slight bow in which cards are held. */
  const bend = (i: number) => i - (stage.hand.length - 1) / 2;
</script>

<svelte:window {onpointermove} {onpointerup} onpointercancel={onpointerup} />

{#snippet heap(side: number, to: 'left' | 'right')}
  <Heap
    count={table.capturedCounts[side]!}
    pistis={table.pistiCards[side]!}
    {to}
  />
{/snippet}

<div
  bind:this={root}
  data-testid="pisti-table"
  data-ask={free ? 'play' : over && !play.moving && !busy ? 'deal' : null}
  class={['pisti', { upright: space.upright }]}
  style:--c="{space.hand}px"
  style:--p="{space.pile}px"
  style:--s="{space.small}px"
>
  <svg class="towel" width={space.W} height={space.H} aria-hidden="true">
    <Towel width={space.W} height={space.H} scale={space.towel} />
  </svg>

  {#if over}
    <HandResult
      {table}
      names={titles}
      {sides}
      busy={busy || play.moving || sending}
      ondeal={() => send({ type: 'deal' })}
    />
  {:else}
    <ul class="rivals" aria-label={t('cardsRivals')}>
      {#each rivals as { place, owner } (place)}
        <li
          class={[place, { turn: table.turn === owner && !table.end }]}
          aria-current={table.turn === owner && !table.end ? 'true' : undefined}
          data-testid="pisti-rival-{owner}"
        >
          <span class="fan" data-place={owner}>
            <PackFan count={table.sizes[owner]!} />
          </span>
          <span class="name">
            {shortName(names[owner]!, place === 'far' ? 16 : 11)}
          </span>
          <span class="sr-only">
            {t('cardsCount', { count: table.sizes[owner]! })}
          </span>
        </li>
      {/each}
    </ul>

    <div
      class="heap theirs"
      role="img"
      aria-label={heapLabel(sides[1])}
      data-heap={sides[1]}
      data-testid="pisti-heap-{sides[1]}"
    >
      {@render heap(sides[1], 'right')}
      {#if table.capturedCounts[sides[1]]}
        <span class="count">
          <b>{titles[sides[1]]}</b>
          {t('cardsCount', { count: table.capturedCounts[sides[1]]! })}
        </span>
      {/if}
    </div>

    <div class="middle">
      <div
        class={['pile', { swept }]}
        style:--to={swept}
        role="img"
        aria-label={middleLabel}
        data-pile
        data-top={top}
        data-testid="pisti-pile"
      >
        {#each pile as { card, from, slam } (card)}
          {const { x, y, turn } = $derived(scatter(card))}
          <span
            class={{ fresh: from, slam: from && slam }}
            style:--at="calc(var(--p) * {x}) calc(var(--p) * {y})"
            style:--turn="{turn}deg"
            style:--from={from}
          >
            <PackCard face={card < 0 ? null : faceOf(card)} />
          </span>
        {/each}
      </div>
      {#if called}
        <p class="call" aria-hidden="true" data-testid="pisti-call">
          {t('pistiCall')}
        </p>
      {/if}
    </div>

    <div
      class="stock"
      role="img"
      aria-label={t('pistiStock', { count: table.stock })}
      data-testid="pisti-stock"
    >
      {#each { length: Math.ceil(table.stock / 6) }, i (i)}
        <span style:translate="{i * -1.2}px {i * -1.6}px">
          <PackCard face={null} />
        </span>
      {/each}
      {#if table.stock}<b class="count">{t('pistiPack')}</b>{/if}
    </div>

    <div class="sheet">
      <Sheet
        names={[titles[sides[0]]!, titles[sides[1]]!]}
        scores={[table.scores[sides[0]]!, table.scores[sides[1]]!]}
        label={`${t('pistiScores', { target: table.target })}: ${sides
          .map((side) => `${titles[side]} ${table.scores[side]}`)
          .join(', ')}`}
        testId="pisti-sheet"
      />
    </div>

    <div class="status">
      <p class="headline" data-testid="turn">{headline}</p>
      <p class="line" data-testid="pisti-line">{line}</p>
      <p class="sr-only" aria-live="polite">
        {note}
        {free ? `${headline}. ${middleLabel}` : ''}
      </p>
    </div>

    <!-- The button lies over the drawing: text on the cards is not part of its name. -->
    <div class="heap ours" data-heap={sides[0]}>
      {@render heap(sides[0], 'left')}
      {#if table.capturedCounts[sides[0]]}
        <span class="count" aria-hidden="true">
          {t('cardsCount', { count: table.capturedCounts[sides[0]]! })}
        </span>
      {/if}
      <svelte:element
        this={stage.known.length ? 'button' : 'div'}
        type={stage.known.length ? 'button' : undefined}
        role={stage.known.length ? undefined : 'img'}
        class="cover"
        aria-label={stage.known.length
          ? `${heapLabel(sides[0])}. ${t('pistiCentreShow')}`
          : heapLabel(sides[0])}
        aria-expanded={stage.known.length ? peek : undefined}
        data-testid="pisti-heap-{sides[0]}"
        onclick={() => stage.known.length && !play.moving && (peek = !peek)}
      ></svelte:element>
    </div>
    {#if peek}
      <div
        class="peek"
        role="img"
        aria-label={t('pistiCentre', {
          cards: stage.known.map((card) => cardName(t, card)).join(', '),
        })}
        data-testid="pisti-centre"
      >
        {#each stage.known as card (card)}
          <span><PackCard face={faceOf(card)} /></span>
        {/each}
      </div>
    {/if}

    <ul class="hand" aria-label={t('cardsHand')} data-testid="pisti-hand">
      {#each stage.hand as card, i (card)}
        {const own = $derived(held?.card === card ? held : null)}
        <li
          class={{ loose: own?.loose, dealt: dealt > 0 }}
          style:--i={i}
          style:rotate="{own ? 0 : bend(i) * 2.2}deg"
          style:translate={own
            ? `${own.x}px ${own.y}px`
            : `0 ${Math.abs(bend(i)) ** 2 * 1.6}px`}
        >
          <button
            type="button"
            aria-disabled={!free}
            data-card={card}
            data-testid="pisti-card"
            onpointerdown={(event) => grab(event, card)}
            onclick={() => press(card)}
            onkeydown={(event) => onkeydown(event, i)}
          >
            <PackCard face={faceOf(card)} label={cardName(t, card)} />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .pisti {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template:
      'far far far' auto
      'left middle right' minmax(0, 1fr)
      'sheet status ours' auto
      'sheet hand ours' auto / minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1fr);
    height: 100dvh;
    overflow: clip;
  }
  .pisti:has(> :global(.over)) {
    grid-template: 100% / 100%;
  }
  .towel {
    position: absolute;
    z-index: -1;
    inset: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* ---- the others ---- */
  .rivals {
    display: contents;
  }
  .rivals li {
    position: relative;
    display: grid;
    justify-items: center;
    text-align: center;
  }
  .far {
    grid-area: far;
    grid-template-columns: auto auto;
    align-items: center;
    justify-self: center;
    gap: 0 16px;
    padding-top: 10px;
  }
  .left {
    grid-area: left;
    align-self: start;
    justify-self: start;
    margin: 2% 0 0 clamp(16px, 5vw, 84px);
  }
  .right {
    grid-area: right;
    align-self: start;
    justify-self: end;
    margin: 2% clamp(16px, 5vw, 84px) 0 0;
  }
  .fan {
    width: calc(var(--s) * 1.5);
    filter: drop-shadow(0 2px 2px rgb(6 20 32 / 0.45));
  }
  .name {
    max-width: 100%;
    font-size: clamp(16px, 2.8vh, 24px);
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .turn .name {
    text-decoration: underline;
    text-decoration-thickness: 4px;
    text-underline-offset: 5px;
  }

  /* ---- the middle ---- */
  .middle {
    position: relative;
    z-index: 2;
    display: grid;
    grid-area: middle;
    place-items: center;
    min-height: 0;
  }
  .pile {
    position: relative;
    width: var(--p);
    aspect-ratio: 1 / 1.4;
  }
  .pile span {
    position: absolute;
    inset: 0;
    translate: var(--at);
    rotate: var(--turn);
    filter: drop-shadow(0 1.5px 1.5px rgb(6 20 32 / 0.5));
  }
  .fresh {
    animation: land 0.2s cubic-bezier(0.3, 0, 0.7, 1);
  }
  /* A pişti is knocked on the table. */
  .slam {
    animation: slam 0.24s cubic-bezier(0.5, 0, 0.9, 0.6);
  }
  @keyframes slam {
    from {
      translate: var(--from);
      rotate: 0deg;
    }
    65% {
      translate: 0 -6%;
      scale: 1.28;
    }
  }
  @keyframes land {
    from {
      translate: var(--from);
      rotate: 0deg;
    }
  }
  /* The hand comes down on the pile, squares it up and draws it home. */
  .swept span {
    translate: 0 0;
    rotate: 0deg;
    transition:
      translate 0.14s,
      rotate 0.14s;
  }
  .swept {
    animation: sweep 0.3s 0.13s cubic-bezier(0.5, 0, 0.6, 1) forwards;
  }
  @keyframes sweep {
    to {
      translate: var(--to);
      scale: var(--shrink, 0.5);
    }
  }
  /* Said out loud, next to the pile and never over its cards. */
  .call {
    position: absolute;
    top: 50%;
    left: calc(50% + var(--p) * 0.92);
    translate: 0 -50%;
    font-size: clamp(46px, 11vmin, 92px);
    font-weight: 800;
    font-stretch: 84%;
    line-height: 1.1;
    white-space: nowrap;
    rotate: -5deg;
  }
  .upright .call {
    top: calc(50% + var(--p) * 0.98);
    left: 50%;
    translate: -50% 0;
  }

  .stock {
    position: relative;
    grid-area: right;
    align-self: end;
    justify-self: end;
    width: var(--s);
    margin: 0 clamp(16px, 5vw, 84px) 36px 0;
    aspect-ratio: 1 / 1.4;
    rotate: 4deg;
  }
  .stock span {
    position: absolute;
    inset: 0;
    filter: drop-shadow(0 1px 1px rgb(6 20 32 / 0.5));
  }

  /* ---- heaps and the sheet ---- */
  .heap {
    display: grid;
    justify-items: start;
    gap: 4px;
  }
  .theirs {
    grid-area: left;
    align-self: end;
    justify-self: start;
    margin: 0 0 12px clamp(16px, 5vw, 84px);
  }
  .ours {
    position: relative;
    grid-area: ours;
    align-self: end;
    justify-self: end;
    justify-items: end;
    margin: 0 clamp(16px, 5vw, 84px) 16px 0;
  }
  .cover {
    position: absolute;
    inset: 0;
    padding: 0;
    border: 0;
    background: none;
  }
  button.cover {
    cursor: pointer;
  }
  .stock .count {
    position: absolute;
    top: calc(100% + 5px);
    left: 0;
    rotate: -4deg;
  }
  .count b {
    display: block;
  }
  .count {
    line-height: 1.2;
    min-width: var(--s);
    font-size: clamp(15px, 2.2vh, 18px);
    text-align: center;
    white-space: nowrap;
  }
  .sheet {
    grid-area: sheet;
    align-self: end;
    justify-self: start;
    width: clamp(96px, 24vh, 210px);
    margin: 0 0 18px clamp(16px, 5vw, 84px);
    rotate: -2deg;
  }
  .peek {
    position: absolute;
    z-index: 4;
    right: clamp(16px, 5vw, 84px);
    bottom: calc(var(--s) * 1.5 + 50px);
    display: flex;
    gap: 6px;
  }
  .peek span {
    width: calc(var(--s) * 1.12);
    filter: drop-shadow(0 3px 3px rgb(6 20 32 / 0.5));
  }

  /* ---- the own side ---- */
  .status {
    grid-area: status;
    padding: 0 8px;
    text-align: center;
  }
  .headline {
    min-height: 1.2em;
    font-size: clamp(21px, 4vh, 34px);
    font-weight: 800;
    font-stretch: 88%;
    line-height: 1.2;
  }
  .line {
    min-height: 1.3em;
    font-size: clamp(16px, 2.4vh, 20px);
    line-height: 1.3;
    text-wrap: balance;
  }
  .hand {
    z-index: 3;
    display: flex;
    grid-area: hand;
    align-self: end;
    justify-content: center;
    gap: calc(var(--c) * 0.07);
    height: calc(var(--c) * 1.4);
    margin: 12px 0 calc(var(--c) * 0.12);
  }
  .hand li {
    width: var(--c);
    transition:
      translate 0.12s,
      rotate 0.12s;
    filter: drop-shadow(0 3px 3px rgb(6 20 32 / 0.45));
  }
  .hand .loose {
    z-index: 5;
    transition: none;
  }
  .hand button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: calc(var(--c) * 0.07);
    background: none;
    cursor: grab;
    touch-action: none;
  }
  .hand button[aria-disabled='true'] {
    cursor: default;
  }
  @media (hover: hover) {
    .hand button:not([aria-disabled='true']):hover {
      translate: 0 -8px;
    }
  }
  .dealt button {
    animation: deal 0.26s calc(var(--i) * 60ms) ease-out backwards;
  }
  @keyframes deal {
    from {
      translate: 34vw -34vh;
      opacity: 0;
    }
  }

  /* ---- held upright ---- */
  .upright {
    grid-template:
      'far far far' auto
      'left middle right' minmax(0, 1fr)
      'sheet middle ours' auto
      'status status status' auto
      'hand hand hand' auto / minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr);
  }
  .upright .far {
    grid-template-columns: auto;
    padding-top: 14px;
  }
  .upright .left,
  .upright .right {
    margin: 0 6px;
  }
  .upright .left,
  .upright .right {
    width: calc(100% - 8px);
    justify-self: center;
  }
  .upright .theirs {
    margin: 0 0 8px 10px;
  }
  .upright .stock {
    margin: 0 16px 34px 0;
  }
  .upright .ours {
    margin: 0 10px 4px 0;
  }
  .upright .sheet {
    width: calc(100% - 12px);
    max-width: 180px;
    margin: 0 0 4px 10px;
  }
  .upright .status {
    min-height: 82px;
    padding: 10px 14px 0;
  }
  .upright .name {
    font-size: clamp(15px, 4.2vw, 24px);
  }
  .left .name,
  .right .name {
    margin-top: 0.35em;
  }
  .upright .peek {
    right: 10px;
    bottom: calc(var(--c) * 1.6 + 82px + var(--s) * 1.5 + 46px);
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .headline {
      font-size: 20px;
    }
    .line {
      font-size: 15px;
    }
    .far {
      padding-top: 4px;
    }
    .hand {
      margin: 4px 0 6px;
    }
    .theirs {
      margin-bottom: 2px;
    }
    .stock {
      margin-bottom: 24px;
    }
    .ours,
    .sheet {
      margin-bottom: 8px;
    }
  }
</style>
