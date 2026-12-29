<script lang="ts">
  import {
    cards,
    colorCards,
    legalActions,
    type CardAction,
    type CardView,
    type CardViewEvent,
    type Colour,
  } from '@masa/game-color-cards';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { tick, untrack } from 'svelte';
  import { innerHeight, innerWidth } from 'svelte/reactivity/window';
  import Card from '../../art/Card.svelte';
  import { cardColours, cardShapes, colourOrder } from '../../art/cards';
  import CardFan from '../../art/CardFan.svelte';
  import Cloth from '../../art/Cloth.svelte';
  import { shortName } from '../../art/draw';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import { cardName, colourNames, layOut, rankName, sorted } from './faces';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    onshown,
  }: TableProps<CardView, CardAction, CardViewEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  /* ---- what happens ---- */

  let root: HTMLElement;
  let stage = $state.raw(untrack(() => view));
  let pile = $state.raw<
    { key: number; card: number; chosen: Colour | null; from: string | null }[]
  >([]);
  /** Backs on their way from the deck to somebody. */
  let dealt = $state.raw<{ key: number; x: string; y: string }[]>([]);
  let note = $state('');
  let lifted = $state<number | null>(null);
  let choosing = $state<{ card: number; announce: boolean } | null>(null);
  let sending = $state(false);
  let count = 0;

  const middleOf = (selector: string) => {
    const box = root.querySelector(selector)?.getBoundingClientRect();
    return box && { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** From the middle of one thing to the middle of another, as a CSS translation. */
  function way(from: string, to: string): { x: string; y: string } | null {
    const a = middleOf(from);
    const b = middleOf(to);
    return a && b ? { x: `${a.x - b.x}px`, y: `${a.y - b.y}px` } : null;
  }
  const placeOf = (owner: number) =>
    owner === seat ? '[data-hand]' : `[data-place="${owner}"]`;
  const lay = (match: CardView, from: string | null) => {
    const card = match.table.top;
    const chosen = cards[card]!.colour === null ? match.table.colour : null;
    pile = [...pile.slice(-3), { key: count++, card, chosen, from }];
  };

  async function deal(owner: number, many: number): Promise<void> {
    const path = way(placeOf(owner), '[data-deck]');
    for (let i = 0; i < Math.min(many, 4); i++) playSound('deal', i * 0.07);
    if (!path || $preferences.reducedMotion) return pause(250);
    dealt = Array.from({ length: Math.min(many, 4) }, () => ({
      key: count++,
      ...path,
    }));
    await pause(300 + 70 * dealt.length);
    dealt = [];
  }

  async function animate({
    event: { action, actor, recipient },
    before,
    after,
  }: {
    event: CardViewEvent;
    before: CardView;
    after: CardView;
  }): Promise<void> {
    const player = names[actor]!;
    lifted = null;
    choosing = null;
    const got = (who: number) =>
      after.table.sizes[who]! - before.table.sizes[who]!;
    if (action.type === 'play') {
      const own = `[data-card="${action.card}"]`;
      const path = way(actor === seat ? own : placeOf(actor), '[data-pile]');
      const card = cardName(t, action.card);
      note =
        after.table.sizes[actor] === 1 && action.announce
          ? t('cardsSaid', { player, card })
          : cards[action.card]!.colour === null
            ? t('cardsPlayedNamed', {
                player,
                card,
                colour: t(colourNames[after.table.colour]),
              })
            : t('cardsPlayed', { player, card });
      stage = after;
      lay(after, path && `${path.x} ${path.y}`);
      playSound('card', path && !$preferences.reducedMotion ? 0.2 : 0);
      if (after.table.sizes[actor] === 1 && action.announce)
        playSound('knuckles', 0.45);
      await pause(420);
      if (recipient !== null) {
        note = t('cardsGiven', {
          player: names[recipient]!,
          count: got(recipient),
        });
        await deal(recipient, got(recipient));
        await pause(500);
      } else if (after.table.catchable !== null && actor !== seat)
        note = t('cardsSilent', { player });
      return;
    }
    if (action.type === 'draw') {
      note = before.table.pendingDraw
        ? t('cardsStackDrew', { player, count: got(actor) })
        : t('cardsDrew', { player });
      await deal(actor, got(actor));
    } else if (action.type === 'pass') note = t('cardsPassed', { player });
    else if (action.type === 'catch') {
      playSound('knuckles');
      note = t('cardsCaught', { player, other: names[recipient!]! });
      await deal(recipient!, got(recipient!));
      stage = after;
      await pause(900);
    } else
      note = t('cardsLeft', {
        player: names[action.type === 'remove-seat' ? action.seat : actor]!,
      });
    stage = after;
  }

  // svelte-ignore state_referenced_locally
  const play = new Playback<CardView, CardViewEvent>(view, events, {
    reduce: (now, event) => colorCards.reduceView(now, event, 0),
    animate,
    reset(now) {
      stage = now;
      lay(now, null);
    },
    onshown,
  });
  // svelte-ignore state_referenced_locally
  lay(view, null);
  $effect(() => play.sync(view, events));

  /* ---- what can be done ---- */

  const table = $derived(stage.table);
  const mine = $derived(seat !== null && !table.end && table.turn === seat);
  const free = $derived(mine && !play.moving && !busy && !sending);
  const legal = $derived(free ? legalActions(stage) : []);
  const playable = $derived(
    new Set(legal.flatMap((a) => (a.type === 'play' ? a.card : []))),
  );
  const canDraw = $derived(legal.some(({ type }) => type === 'draw'));
  const canPass = $derived(legal.some(({ type }) => type === 'pass'));
  const stuck = $derived(canPass && playable.size === 0);
  const almostOut = $derived(stage.hand.length === 2);
  const catchable = $derived(
    seat !== null &&
      !busy &&
      !sending &&
      table.status[seat] === 'playing' &&
      table.catchable === view.table.catchable &&
      table.catchable !== seat
      ? table.catchable
      : null,
  );

  async function send(action: CardAction): Promise<void> {
    sending = true;
    lifted = null;
    choosing = null;
    await act(action);
    sending = false;
  }

  function throwCard(card: number, announce: boolean): void {
    if (cards[card]!.colour !== null) {
      void send({ type: 'play', card, ...(announce ? { announce } : {}) });
      return;
    }
    choosing = { card, announce };
    void tick().then(() =>
      root.querySelector<HTMLElement>('[data-colour]')?.focus(),
    );
  }
  function press(card: number): void {
    if (!playable.has(card)) return;
    if (lifted === card) throwCard(card, false);
    else {
      lifted = card;
      choosing = null;
    }
  }
  function name(colour: Colour): void {
    if (!choosing) return;
    const { card, announce } = choosing;
    void send({
      type: 'play',
      card,
      colour,
      ...(announce ? { announce } : {}),
    });
  }
  function stopChoosing(): void {
    const card = choosing?.card;
    choosing = null;
    root.querySelector<HTMLElement>(`[data-card="${card}"]`)?.focus();
  }

  /* The drawn card does not fit: there is nothing left to decide. */
  $effect(() => {
    if (!stuck) return;
    const timer = setTimeout(() => void send({ type: 'pass' }), 1100);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    if (free) void tick().then(() => offerFocus(root, '[data-next]'));
  });

  /* ---- where things lie ---- */

  const space = $derived.by(() => {
    const W = innerWidth.current ?? 1280;
    const H = innerHeight.current ?? 800;
    const upright = H > W;
    const between = (low: number, value: number, high: number) =>
      Math.min(Math.max(low, value), high);
    return {
      W,
      H,
      upright,
      hand: upright
        ? Math.min(0.27 * W, 0.155 * H, 190)
        : between(60, 0.2 * H, 210),
      wide: Math.min(W - (W < 760 ? 20 : 120), 1100),
      cloth: W < 760 || H < 500 ? 0.6 : 0.8,
    };
  });
  const hand = $derived(sorted(stage.hand));
  const held = $derived(layOut(hand.length, space.wide, space.hand));
  /** The status takes one line of text and a button beside each other. */
  const tight = $derived(space.upright && space.H < 700);
  /** Deck and pile get what the hand leaves over. */
  const size = $derived.by(() => {
    const { upright, W, H } = space;
    const left = H - held.height - room * held.card;
    // The row above it hangs into the middle by 0.62 of a card.
    if (!upright)
      return Math.max(
        54,
        Math.min(0.19 * H, (left - (H < 520 ? 62 : 130)) / 2.3),
      );
    return Math.max(
      50,
      Math.min(0.26 * W, 0.135 * H, 180, (left - (tight ? 250 : 310)) / 1.6),
    );
  });
  const rivals = $derived(
    names.length < 2
      ? []
      : Array.from(
          { length: names.length - (seat === null ? 0 : 1) },
          (_, i) => ((seat ?? -1) + 1 + i) % names.length,
        ),
  );
  /** Free space over the hand for the lifted card, in card widths. */
  const room = 0.2;
  const tilts = [-8, 6, -2, 5, -5, 3];

  /* ---- words ---- */

  const upper = (text: string) =>
    text.charAt(0).toLocaleUpperCase($preferences.locale) + text.slice(1);
  const headline = $derived(
    table.end
      ? ''
      : mine
        ? t('turnYou')
        : t('turnOf', { player: names[table.turn]! }),
  );
  const line = $derived.by(() => {
    if (choosing) return '';
    if (table.pendingDraw && lifted === null) {
      const count = table.pendingDraw;
      return free
        ? t('cardsStackDue', {
            count,
            card: cards[table.top]!.rank === 'draw-four' ? '+4' : '+2',
          })
        : t('cardsStackWaiting', { count });
    }
    if (!free) return note;
    if (lifted !== null)
      return almostOut ? t('cardsWillBeOne') : t('cardsTapAgain');
    if (stuck) return t('cardsDrawnStuck');
    if (canPass) return t('cardsDrawn');
    if (playable.size === 0) return t('cardsNoMatch');
    const colour = upper(t(colourNames[table.colour]));
    return cards[table.top]!.colour === null
      ? t('cardsMatchColour', { colour })
      : t('cardsMatch', { colour, rank: rankName(t, table.top) });
  });
  const topLabel = $derived(
    cards[table.top]!.colour === null
      ? t('cardsTopNamed', {
          card: cardName(t, table.top),
          colour: t(colourNames[table.colour]),
        })
      : t('cardsTop', { card: cardName(t, table.top) }),
  );
</script>

<div
  bind:this={root}
  class={[
    'cloth',
    { upright: space.upright, tight, stacking: table.options?.stack === 'yes' },
  ]}
  style:--card="{size}px"
>
  <svg class="border" width={space.W} height={space.H} aria-hidden="true">
    <Cloth width={space.W} height={space.H} scale={space.cloth} />
  </svg>

  <ul
    class={['rivals', { few: rivals.length < 2 }]}
    aria-label={t('cardsRivals')}
    style:--between={Math.max(1, rivals.length - 2)}
    style:--all={rivals.length}
  >
    {#each rivals as rival (rival)}
      {const removed = $derived(table.status[rival] === 'removed')}
      {const left = $derived(removed ? 0 : table.sizes[rival]!)}
      {const out = $derived(table.status[rival] !== 'playing')}
      <li
        class={{ turn: table.turn === rival && !table.end, out }}
        aria-current={table.turn === rival && !table.end ? 'true' : undefined}
        data-testid="rival-{rival}"
      >
        <span class="fan" data-place={rival}><CardFan count={left} /></span>
        <span class="who">
          <span class="name">{shortName(names[rival]!, 16)}</span>
          {#if catchable === rival}
            <button
              type="button"
              class="catch"
              aria-label={t('cardsCatchLabel', { player: names[rival]! })}
              data-testid="cards-catch"
              onclick={() => send({ type: 'catch' })}
            >
              {t('cardsCatch')}
            </button>
          {:else}
            <span class="count">
              {removed
                ? t('cardsRemoved')
                : out
                  ? t('cardsOut')
                  : left === 1 && table.catchable !== rival
                    ? t('cardsOnlyOne')
                    : t('cardsCount', { count: left })}
            </span>
          {/if}
        </span>
      </li>
    {/each}
  </ul>

  <div class="middle">
    <svg
      class={['way', { back: table.direction < 0 }]}
      viewBox="-100 -56 200 112"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g
        fill="none"
        stroke="#a65c68"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          stroke-dasharray="5 4.5"
          d="M-62-44C-108-22-108 22-62 44M62 44C108 22 108-22 62-44"
        />
        <path d="M-72-47L-60-45L-66-34M72 47L60 45L66 34" />
      </g>
    </svg>
    <button
      type="button"
      class={['deck', { ready: canDraw && playable.size === 0 }]}
      aria-label={canDraw
        ? table.pendingDraw
          ? t('cardsStackDraw', { count: table.pendingDraw })
          : t('cardsDeck')
        : t('cardsDeckIdle')}
      aria-disabled={!canDraw}
      data-deck
      data-next={canDraw && playable.size === 0 ? '' : undefined}
      data-testid="cards-deck"
      onclick={() => canDraw && send({ type: 'draw' })}
    >
      <span class="back low"><Card face={null} /></span>
      <span class="back"><Card face={null} /></span>
      {#each dealt as { key, x, y }, i (key)}
        <span
          class="back dealt"
          style:--x={x}
          style:--y={y}
          style:animation-delay="{i * 70}ms"
        >
          <Card face={null} />
        </span>
      {/each}
    </button>
    <div class="pile" data-pile>
      {#each pile as { key, card, chosen, from }, i (key)}
        <span
          class={['played', { fresh: from && i === pile.length - 1 }]}
          style:rotate="{tilts[key % 6]}deg"
          style:--from={from ?? '0 0'}
          data-testid={i === pile.length - 1 ? 'cards-top' : undefined}
        >
          <Card
            face={cards[card]!}
            {chosen}
            label={i === pile.length - 1 ? topLabel : undefined}
          />
        </span>
      {/each}
    </div>

    {#if choosing}
      <div
        class="colours"
        role="dialog"
        tabindex="-1"
        aria-label={t('cardsChooseColour')}
        data-testid="cards-colours"
        onkeydown={(event) => {
          if (event.key === 'Escape') stopChoosing();
        }}
      >
        <p>{t('cardsChooseColour')}</p>
        {#each colourOrder as colour (colour)}
          <button
            type="button"
            style:background={cardColours[colour].fill}
            style:color={cardColours[colour].print}
            data-colour={colour}
            data-testid="cards-colour-{colour}"
            onclick={() => name(colour)}
          >
            <svg viewBox="-60 -62 120 124" aria-hidden="true">
              <path d={cardShapes[colour]} fill="currentColor" />
            </svg>
            {upper(t(colourNames[colour]))}
          </button>
        {/each}
      </div>
    {/if}
  </div>

  <div class="status">
    <div>
      <p class="headline" data-testid="turn">{headline}</p>
      <p
        class="line"
        data-testid="cards-line"
        data-pending-draw={table.pendingDraw}
      >
        {line}
      </p>
    </div>
    <p class="sr-only" aria-live="polite">
      {free ? note : ''}
      {headline}
      {line}
    </p>
    {#if lifted !== null && almostOut && !choosing}
      <Button
        variant="main"
        testId="cards-announce"
        onclick={() => lifted !== null && throwCard(lifted, true)}
      >
        <span aria-hidden="true">{t('cardsAnnounce')}</span>
        <span class="sr-only">{t('cardsAnnounceLabel')}</span>
      </Button>
    {:else if canPass && !stuck && lifted === null}
      <Button testId="cards-pass" onclick={() => send({ type: 'pass' })}>
        {t('cardsPass')}
      </Button>
    {/if}
  </div>

  {#if seat !== null}
    <ul
      class="hand"
      aria-label={t('cardsHand')}
      style:height="{held.height + held.card * room}px"
      style:width="{held.width}px"
      style:--held="{held.card}px"
      data-hand
      data-testid="cards-hand"
    >
      {#each hand as card, i (card)}
        {const { x, y, turn } = $derived(held.at[i]!)}
        {const fits = $derived(playable.has(card))}
        {const up = $derived(lifted === card ? room : fits ? 0.07 : 0)}
        <li
          style:transform="translate({x}px, {y + held.card * (room - up)}px)
          rotate({turn}deg)"
        >
          {#if fits}
            <button
              type="button"
              aria-pressed={lifted === card}
              data-card={card}
              data-next={i === hand.findIndex((id) => playable.has(id))
                ? ''
                : undefined}
              data-testid="card-playable"
              onclick={() => press(card)}
            >
              <Card face={cards[card]!} label={cardName(t, card)} />
            </button>
          {:else}
            <span data-card={card}>
              <Card face={cards[card]!} label={cardName(t, card)} />
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .cloth {
    position: relative;
    display: grid;
    grid-template: auto minmax(0, 1fr) auto auto / minmax(0, 1fr);
    height: 100dvh;
    overflow: clip;
  }
  .border {
    position: absolute;
    inset: 0;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rivals {
    position: relative;
    z-index: 1;
    display: grid;
    grid-area: 1 / 1 / 3 / 2;
    grid-template-columns:
      clamp(104px, 17vw, 230px) repeat(var(--between), minmax(0, 1fr))
      clamp(104px, 17vw, 230px);
    align-items: start;
    padding: 12px clamp(16px, 2.6vw, 40px) 0;
    pointer-events: none;
  }
  .rivals li {
    display: grid;
    justify-items: center;
    align-self: center;
    text-align: center;
  }
  .rivals li:first-child {
    grid-column: 1;
  }
  .rivals li:last-child {
    grid-column: -2;
  }
  .rivals li:not(:first-child, :last-child),
  .few li:only-child {
    grid-template-columns: auto auto;
    align-items: center;
    align-self: start;
    justify-content: center;
    gap: 0 12px;
    text-align: left;
  }
  .few li:only-child {
    grid-column: 1 / -1;
  }
  .fan {
    width: calc(var(--card) * 1.3);
    filter: drop-shadow(0 2px 2px rgb(20 0 5 / 0.45));
  }
  .few .fan,
  .rivals li:not(:first-child, :last-child) .fan {
    width: calc(var(--card) * 0.95);
  }
  .name {
    display: block;
    font-size: clamp(17px, 2.9vh, 25px);
    font-weight: 700;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .turn .name {
    text-decoration: underline;
    text-decoration-thickness: 4px;
    text-underline-offset: 5px;
  }
  .count {
    display: block;
    margin-top: 4px;
    font-size: 17px;
  }
  .out {
    opacity: 0.75;
  }
  .catch {
    min-height: 44px;
    margin-top: 4px;
    padding: 0 14px;
    border: 0;
    border-radius: 8px;
    background: #fff4ea;
    color: #581d2a;
    font-size: 18px;
    font-weight: 800;
    cursor: pointer;
    pointer-events: auto;
  }

  .middle {
    position: relative;
    display: flex;
    grid-area: 2 / 1;
    align-items: center;
    justify-content: center;
    gap: calc(var(--card) * 0.34);
    min-height: 0;
    padding-top: calc(var(--card) * 0.62);
  }
  .way {
    position: absolute;
    inset: 0;
    top: calc(var(--card) * 0.62);
    margin: auto;
    width: calc(var(--card) * 4.5);
    height: calc(var(--card) * 2.3);
    transition: scale 0.3s;
  }
  .way.back {
    scale: -1 1;
  }
  .deck,
  .pile {
    position: relative;
    width: var(--card);
    aspect-ratio: 2 / 3;
    filter: drop-shadow(0 3px 3px rgb(20 0 5 / 0.45));
  }
  .deck {
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: none;
    cursor: pointer;
  }
  .deck[aria-disabled='true'] {
    cursor: default;
  }
  .back,
  .played {
    position: absolute;
    inset: 0;
  }
  .low {
    translate: -4px 5px;
  }
  .ready .back:not(.low) {
    translate: 3px -8px;
    rotate: 2deg;
  }
  .dealt {
    animation: deal 0.3s ease-in both;
  }
  @keyframes deal {
    to {
      translate: var(--x) var(--y);
      scale: 0.5;
    }
  }
  .pile {
    width: calc(var(--card) * 1.1);
  }
  .fresh {
    animation: land 0.3s ease-out;
  }
  @keyframes land {
    from {
      translate: var(--from);
    }
  }

  .colours {
    position: absolute;
    z-index: 4;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    padding: 10px;
    border-radius: 10px;
    background: #fffdf7;
    color: #211b18;
    box-shadow: 0 8px 20px rgb(20 0 5 / 0.5);
  }
  .colours p {
    grid-column: 1 / 3;
    font-weight: 700;
    text-align: center;
  }
  .colours button {
    display: grid;
    justify-items: center;
    min-width: 116px;
    padding: 10px 8px 6px;
    border: 0;
    border-radius: 6px;
    font-size: 18px;
    font-weight: 700;
    cursor: pointer;
  }
  .colours svg {
    width: clamp(34px, 7vh, 60px);
  }

  .status {
    position: relative;
    z-index: 1;
    display: grid;
    grid-area: 3 / 1;
    justify-items: center;
    align-content: end;
    padding: 0 16px;
    text-align: center;
  }
  .headline {
    min-height: 1.2em;
    font-size: clamp(22px, 3.8vh, 32px);
    font-weight: 700;
    line-height: 1.2;
  }
  .line {
    min-height: 1.3em;
    font-size: 18px;
    line-height: 1.3;
  }
  .status :global(.ui-button) {
    margin-top: 8px;
  }

  .hand {
    position: relative;
    z-index: 1;
    grid-area: 4 / 1;
    justify-self: center;
    margin-top: 6px;
  }
  .stacking .hand {
    margin-bottom: 10px;
  }
  .hand li {
    position: absolute;
    top: 0;
    left: calc(50% - var(--held) / 2);
    width: var(--held);
    transition: transform 0.16s;
    filter: drop-shadow(0 2px 2px rgb(20 0 5 / 0.4));
  }
  .hand button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: none;
    cursor: pointer;
  }
  @media (hover: hover) {
    .hand button:hover {
      translate: 0 -8px;
    }
  }

  .upright .rivals {
    grid-area: 1 / 1;
    grid-template-columns: repeat(var(--all), minmax(0, 1fr));
    gap: 6px;
    min-height: 170px;
    padding: 68px 12px 0;
  }
  .upright .rivals li:nth-child(n) {
    display: grid;
    grid-column: auto;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    align-self: start;
    text-align: center;
  }
  .upright .rivals .fan:nth-child(n) {
    width: min(100%, 22vw, 170px);
  }
  .upright .name {
    margin-top: 4px;
    font-size: clamp(15px, 2.2vw, 24px);
  }
  .upright .catch {
    padding: 0 6px;
    font-size: 16px;
  }
  .upright .middle {
    padding-top: 0;
  }
  .upright .way {
    top: 0;
    width: min(94vw, calc(var(--card) * 4));
  }
  .upright .count {
    font-size: clamp(14px, 4.1vw, 17px);
    white-space: nowrap;
  }
  .upright .status {
    align-content: center;
    min-height: 122px;
  }
  .tight .status {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    min-height: 62px;
  }
  .tight .status :global(.ui-button) {
    flex: none;
    margin: 0;
  }
  @media (max-height: 520px) and (orientation: landscape) {
    .status {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
    }
    .status > div {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: center;
      gap: 0 14px;
    }
    .status :global(.ui-button) {
      min-height: 44px;
      margin: 0;
    }
    .hand {
      margin-top: 2px;
    }
  }
</style>
