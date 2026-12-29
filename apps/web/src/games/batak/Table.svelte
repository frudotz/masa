<script lang="ts">
  import {
    batak,
    cards,
    forcedBid,
    formOf,
    legalActions,
    openSeat,
    optionsOf,
    tricksOf,
    type BatakAction,
    type BatakView,
    type BatakViewEvent,
  } from '@masa/game-batak';
  import type { MessageKey } from '@masa/i18n';
  import { tick, untrack } from 'svelte';
  import { innerWidth, innerHeight } from 'svelte/reactivity/window';
  import PackCard from '../../art/PackCard.svelte';
  import PackFan from '../../art/PackFan.svelte';
  import { suitShapes } from '../../art/pack';
  import { shortName } from '../../art/draw';
  import { preferences } from '../../lib/preferences/preferences';
  import { tLocale } from '../../lib/i18n';
  import { playSound } from '../../lib/sound';
  import { offerFocus } from '../hands';
  import { Playback, pause } from '../playback.svelte';
  import type { TableProps } from '../types';
  import { cardName, fan, openLayout, reason, sorted, suitNames } from './hand';
  import OpenHand from './OpenHand.svelte';
  import Sheet from './Sheet.svelte';
  import Trick from './Trick.svelte';
  import Result from './Result.svelte';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<BatakView, BatakAction, BatakViewEvent> = $props();
  const t = (key: MessageKey, params?: Record<string, string | number>) =>
    tLocale($preferences.locale, key, params);
  const id = $props.id();
  let root: HTMLElement | undefined;
  let stage = $state.raw(untrack(() => view));
  let sending = $state(false);
  let fresh = $state<number | null>(null);
  let swept = $state<string | null>(null);
  let note = $state('');
  let warning = $state('');
  let winner = $state<number | null>(null);
  let calls = $state.raw<Readonly<Record<number, string>>>({});
  const me = $derived(seat ?? 0);
  const table = $derived(stage.table);
  const namesHere = $derived(
    names.map((name, i) => (i === seat && !shared ? t('pistiYou') : name)),
  );
  const mine = $derived(
    stage.seat === seat && seat !== null && table.turn === seat,
  );
  const moves = $derived(legalActions(stage));
  const bids = $derived(moves.filter((a) => a.type === 'bid'));
  let index = $state(0);
  const bid = $derived(bids[index] ?? bids[0]);
  const plays = $derived(
    moves.filter((a) => a.type === 'play').map((a) => a.card),
  );
  // svelte-ignore state_referenced_locally
  const play = new Playback<BatakView, BatakViewEvent>(view, events, {
    reduce: (before, event) => batak.reduceView(before, event, 0),
    animate,
    reset(now) {
      stage = now;
      calls = {};
      note = '';
      warning = '';
      winner = null;
      fresh = null;
      swept = null;
      index = 0;
    },
    onshown,
  });
  $effect(() => play.sync(view, events));
  const ready = $derived(!busy && !sending && !play.moving);
  const ask = $derived(
    ready && moves.length
      ? table.phase === 'bidding'
        ? 'bid'
        : moves[0]!.type
      : null,
  );
  const W = $derived(innerWidth.current ?? 1280);
  const H = $derived(innerHeight.current ?? 800);
  /** The open hand in pairs. Its cards come down to where one plays when it is their turn. */
  const opened = $derived(openSeat(table));
  const lent = $derived(opened !== null && mine && table.from === opened);
  const hand = $derived(sorted(lent ? table.open! : stage.hand));
  const spread = $derived(lent ? stage.hand : (table.open ?? []));
  const spreadSide = $derived(
    opened === null ? 0 : (((opened - me + 4) % 4) as 0 | 1 | 2 | 3),
  );
  const laid = $derived(openLayout(W, H, spreadSide === 2, spread));
  const listed = (held: readonly number[]) =>
    sorted(held)
      .map((card) => cardName(t, card))
      .join(', ');
  const formName = $derived(
    t(
      (
        {
          auction: 'batakFormAuction',
          pairs: 'batakFormPairs',
          spades: 'batakFormSpades',
        } as const
      )[formOf(table)],
    ),
  );
  const layout = $derived(fan(W, H, Math.max(1, hand.length)));
  const sides = ['near', 'right', 'far', 'left'];
  const auction = $derived(
    table.phase === 'bidding' || table.phase === 'trump',
  );
  const tip = $derived.by(() => {
    if (warning) return warning;
    if (winner !== null)
      return t(winner === seat && !shared ? 'batakYouWon' : 'batakWinner', {
        player: shortName(names[winner]!, 14),
      });
    if (opened === me && !shared && !play.moving && table.turn !== me)
      return table.from === me
        ? t('batakOpenOther')
        : t('turnOf', { player: shortName(names[table.turn]!, 14) });
    if (!mine || play.moving)
      return t('turnOf', { player: shortName(names[table.turn]!, 14) });
    if (table.phase === 'bidding') return t('batakAsk');
    if (table.phase === 'trump') return t('batakChoose');
    if (lent) return t('batakOpenTurn');
    if (!table.trick.length) return t('batakLead');
    return shared ? t('turnOf', { player: names[me]! }) : t('turnYou');
  });

  /** The middle is already translated by half its own width and height. */
  function way(to: number) {
    const box = (selector: string) =>
      root?.querySelector(selector)?.getBoundingClientRect();
    const a = box('.middle'),
      b = box('[data-seat="' + to + '"]');
    if (!a || !b || $preferences.reducedMotion) return null;
    return (
      b.x +
      b.width / 2 -
      a.x -
      a.width +
      'px ' +
      (b.y + b.height / 2 - a.y - a.height) +
      'px'
    );
  }
  async function animate({
    event,
    before,
    after,
  }: {
    event: BatakViewEvent;
    before: BatakView;
    after: BatakView;
  }) {
    const { actor, action } = event;
    warning = '';
    note = '';
    index = 0;
    const player = names[actor]!;
    if (action.type === 'play') {
      fresh = action.card;
      const { seat: from } = after.table.played.at(-1)!;
      const trick = [...before.table.trick, { seat: from, card: action.card }];
      stage = {
        ...after,
        table: {
          ...before.table,
          trick,
          sizes: after.table.sizes,
          ...(after.table.open && { open: after.table.open }),
        },
      };
      note = t('cardsPlayed', { player, card: cardName(t, action.card) });
      playSound('card', 0.12);
      if (trick.length === 4) {
        // Whose packet grew. In pairs the one on turn can be the partner of the winner.
        winner = after.table.tricks.findIndex(
          (n, i) => n !== before.table.tricks[i],
        );
        await pause(1350);
        swept = way(winner);
        playSound('deal');
        if (swept) await pause(310);
        swept = null;
        winner = null;
      } else await pause(340);
      fresh = null;
      stage = after;
      if (after.table.end) await pause(2200);
      return;
    }
    stage = after;
    if (action.type === 'deal') {
      calls = {};
      playSound('deal');
      playSound('deal', 0.12);
      return pause(300);
    }
    if (action.type === 'pass' || action.type === 'bid') {
      const speech =
        action.type === 'pass' ? t('batakPass') : String(action.bid);
      calls = { ...calls, [actor]: speech };
      note = player + ', ' + speech;
      if (action.type === 'pass') playSound('knuckles');
      return pause(650);
    }
    if (action.type === 'trump') {
      note =
        player + ', ' + t('batakTrump', { suit: t(suitNames[action.suit]) });
      return pause(450);
    }
  }
  async function send(action: BatakAction) {
    if (!ask) return;
    sending = true;
    try {
      await act(action);
    } finally {
      sending = false;
    }
  }
  function press(card: number) {
    if (ask !== 'play') return;
    if (!plays.includes(card)) {
      warning = t(reason(table, card, plays[0]!));
      return;
    }
    void send({ type: 'play', card });
  }
  function arrow(event: KeyboardEvent, i: number) {
    const step = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -layout.n,
      ArrowDown: layout.n,
    }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = root?.querySelectorAll<HTMLElement>('[data-card]');
    all?.[(i + step + hand.length) % hand.length]?.focus();
  }
  $effect(() => {
    const target =
      ask === 'play'
        ? '[data-card][aria-disabled=false]'
        : ask === 'deal'
          ? '.next button'
          : ask
            ? '.choose:not(:disabled)'
            : null;
    if (target) void tick().then(() => offerFocus(root, target));
  });
</script>

{#snippet pip(suit: keyof typeof suitShapes)}
  <svg class="pip" viewBox="-60 -60 120 120" aria-hidden="true">
    <path
      d={suitShapes[suit]}
      fill={suit === 'hearts' || suit === 'diamonds' ? '#ff8879' : '#fff8e6'}
    />
  </svg>
{/snippet}

<div
  class="cloth"
  bind:this={root}
  data-testid="batak-table"
  data-ask={ask}
  style:--held="{layout.height}px"
  style:--paper="{layout.paper}px"
>
  <svg class="weave" width="100%" height="100%" aria-hidden="true">
    <pattern {id} width="8" height="6" patternUnits="userSpaceOnUse">
      <path d="M0 1l4 3 4-3" stroke="#0d403c" stroke-width="1" fill="none" />
    </pattern>
    <rect width="100%" height="100%" fill="url(#{id})" />
  </svg>
  {#if table.result}
    <Result
      {table}
      names={namesHere}
      own={shared ? null : seat}
      {me}
      busy={!ask}
      ondeal={() => send({ type: 'deal' })}
    />
  {:else}
    <div class="sheet">
      <Sheet {table} names={namesHere} own={shared ? null : seat} small />
    </div>
    <div class="round">
      <span data-testid="batak-form">{formName}</span>
      {t('batakHand', { hand: table.hand, limit: optionsOf(table).hands })}
    </div>
    {#each sides as side, i (side)}
      {const owner = $derived((me + i) % 4)}
      {const count = $derived(table.tricks[owner]!)}
      {const saying = $derived(
        table.declared
          ? table.declared[owner]
          : table.bidder === owner
            ? table.bid
            : table.passed.includes(owner)
              ? t('batakPass')
              : calls[owner],
      )}
      <div
        class={[
          'seat',
          side,
          {
            active:
              (table.from ?? table.turn) === owner &&
              winner === null &&
              !play.moving,
            shows: owner === opened,
          },
        ]}
        data-seat={owner}
        data-testid="batak-rival-{owner}"
      >
        {#if i}
          {#if owner === opened}
            <div
              class="spread"
              style:--slip="{laid.size}px"
              style:--columns={laid.columns}
            >
              <OpenHand
                cards={spread}
                label={t(lent ? 'batakYourCards' : 'batakOpenHand', {
                  player: names[owner]!,
                  cards: listed(spread),
                })}
              />
            </div>
          {:else}
            <div class="backs"><PackFan count={table.sizes[owner]!} /></div>
          {/if}
          <b>
            {lent && owner === opened
              ? t('batakYourHand')
              : shortName(names[owner]!, 12)}
          </b>
          <span class="sr-only">
            {t('cardsCount', { count: table.sizes[owner]! })}
          </span>
        {/if}
        {#if auction}
          {#if saying}<span
              class="said"
              role="img"
              aria-label={namesHere[owner] + ', ' + saying}
            >
              “{saying}”
            </span>{/if}
        {:else}
          <div
            class="packet"
            role="img"
            aria-label={t('batakCount', { player: namesHere[owner]!, count })}
          >
            {#if count}
              <span
                class="pile"
                style:width="calc(var(--back) * {1 + 0.22 * (count - 1)})"
              >
                {#each { length: count }, j (j)}<span
                    style:translate="{j * 22}% 0"
                    style:rotate="{j % 2 ? 4 : -4}deg"
                  >
                    <PackCard face={null} />
                  </span>{/each}
              </span>
            {/if}
            <strong>
              {count}{table.declared
                ? ' / ' + table.declared[owner]
                : table.bidder === owner && opened === null
                  ? ' / ' + table.bid
                  : ''}
            </strong>
          </div>
        {/if}
      </div>
    {/each}
    <div class={['middle', { swept }]} style:--to={swept} data-winner={winner}>
      {#if auction}
        <div class="auction">
          <h2>
            {t(table.declared ? 'batakPromise' : 'batakBid')}{table.bid
              ? ' ' + table.bid
              : ''}
          </h2>
          {#if table.bidder !== null}<p>
              {table.passed.length === 4
                ? t('batakForced', { bid: forcedBid(table) })
                : namesHere[table.bidder]}
            </p>{/if}
          {#if table.phase === 'bidding' && bid}
            <div class="options">
              {#if !table.declared}
                <button
                  type="button"
                  class="pass"
                  data-testid="batak-pass"
                  disabled={!ask}
                  onclick={() => send({ type: 'pass' })}
                >
                  {t('batakPass')}
                </button>
              {/if}
              <button
                type="button"
                disabled={!ask || !index}
                aria-label={t('batakDown')}
                onclick={() => index--}
              >
                −
              </button>
              <button
                type="button"
                class="choose"
                data-testid="batak-bid"
                disabled={!ask}
                onclick={() => bid && send(bid)}
              >
                {t('batakSay', { bid: bid.bid })}
              </button>
              <button
                type="button"
                disabled={!ask || index === bids.length - 1}
                aria-label={t('batakUp')}
                onclick={() => index++}
              >
                +
              </button>
            </div>
          {:else if table.phase === 'trump' && mine}
            <div class="options">
              {#each moves.filter((a) => a.type === 'trump') as move (move.suit)}
                <button
                  class="choose"
                  data-testid="batak-trump"
                  disabled={!ask}
                  type="button"
                  onclick={() => send(move)}
                >
                  {@render pip(move.suit)}{t(suitNames[move.suit])}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {:else}
        <Trick plays={table.trick} {names} {me} {fresh} />
      {/if}
    </div>
    <div class="status">
      {#if table.trump}
        <div class="contract" data-testid="batak-contract">
          {#if table.bidder !== null}
            <span>{namesHere[table.bidder]}</span>
            <b>
              {opened === null
                ? table.bid
                : tricksOf(table, table.bidder) + ' / ' + table.bid}
            </b>
          {/if}
          {@render pip(table.trump)}
          <span>{t('batakTrump', { suit: t(suitNames[table.trump]) })}</span>
        </div>
      {/if}
      <p data-testid="turn" class={{ warning }}>{tip}</p>
    </div>
    <p class="sr-only" aria-live="polite" aria-atomic="true">{note} {tip}</p>
    <ul
      class="hand"
      aria-label={lent
        ? t('batakOpenHand', {
            player: names[opened!]!,
            cards: String(hand.length),
          })
        : t('cardsHand')}
      data-testid="batak-hand"
      style:width="{layout.wide}px"
      style:left="{Math.floor((W - layout.wide) / 2)}px"
    >
      {#each hand as card, i (card)}
        {const first = $derived(i < layout.n)}
        {const length = $derived(first ? layout.n : hand.length - layout.n)}
        {const bent = $derived(
          ((i % layout.n) - (length - 1) / 2) / Math.max(3, (length - 1) / 2),
        )}
        {const last = $derived(i % layout.n === length - 1)}
        {const legal = $derived(plays.includes(card))}
        <li
          style:left="{Math.floor(
            ((i % layout.n) + (layout.n - length) / 2) * layout.step,
          )}px"
          style:top="{(first ? 0 : layout.pitch) +
            layout.bow * bent * bent +
            10}px"
          style:width="{last ? layout.paper : layout.step}px"
          style:--angle="{bent * (W < 360 ? 4 : 7)}deg"
          class={{ upper: first && layout.rows === 2 }}
          style:--pitch="{layout.pitch}px"
        >
          <button
            type="button"
            data-testid="batak-card"
            data-card={card}
            aria-disabled={ask !== 'play' || !legal}
            class={{ illegal: ask === 'play' && !legal }}
            onclick={() => press(card)}
            onkeydown={(event) => arrow(event, i)}
          >
            <span>
              <PackCard
                face={cards[card]!}
                label={cardName(t, card) +
                  (ask === 'play' && !legal
                    ? ', ' + t(reason(table, card, plays[0]!))
                    : '')}
              />
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .cloth {
    --back: clamp(21px, 4.3dvh, 42px);
    --fan: min(15vw, 19dvh, 192px);
    --top: calc(var(--fan) * 0.65 + 46px);
    --base: calc(var(--held) + clamp(58px, 10dvh, 92px));
    position: relative;
    height: 100dvh;
    overflow: clip;
    isolation: isolate;
    font-size: clamp(16px, 2.7dvh, 25px);
    text-align: center;
  }
  .weave {
    position: absolute;
    inset: 0;
    z-index: -1;
    opacity: 0.68;
  }
  .cloth:before {
    content: '';
    position: absolute;
    inset: 8px;
    border: 1.5px dashed #c2ab70;
    outline: 1px solid #8d875b;
    outline-offset: 4px;
    border-radius: 30px;
    z-index: -1;
  }
  .round,
  .sheet,
  .seat,
  .middle,
  .status,
  .hand {
    position: absolute;
  }
  .sheet {
    top: clamp(14px, 3vh, 32px);
    right: 2.5%;
    width: clamp(132px, 18vw, 238px);
  }
  .round {
    left: 120px;
    top: 24px;
    font-weight: 600;
  }
  .seat {
    display: grid;
    justify-items: center;
    gap: 3px;
    line-height: 1.12;
  }
  .backs {
    width: var(--fan);
    filter: drop-shadow(0 2px 2px #061d1d77);
  }
  .spread {
    filter: drop-shadow(0 1px 2px #061d1d99);
  }
  .round span {
    display: block;
    color: #ffdb89;
  }
  .seat b {
    max-width: 21vw;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .active b {
    text-decoration: underline;
    text-decoration-color: #ffdb89;
    text-underline-offset: 3px;
  }
  .left,
  .right {
    top: calc((var(--top) + 100% - var(--base)) / 2);
    translate: -50% -50%;
  }
  .left {
    left: 14%;
  }
  .right {
    left: 86%;
  }
  .far {
    left: 50%;
    translate: -50% 0;
    top: 15px;
    grid-auto-flow: column;
    align-items: center;
    gap: 12px;
  }
  .near {
    translate: -50% 0;
    bottom: calc(var(--held) + 14px);
    left: 16%;
  }
  .said {
    font: clamp(25px, 5dvh, 46px)/1.1 var(--hand);
    color: #ffdb89;
    rotate: -5deg;
  }
  .packet {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.4em;
    margin-top: 4px;
    font-size: 1.13em;
    color: #ffdb89;
  }
  .pile {
    display: block;
    position: relative;
    height: calc(var(--back) * 1.4);
  }
  .pile > span {
    width: var(--back);
    position: absolute;
    left: 0;
    filter: drop-shadow(0 1px 1px #061d1db3);
  }
  .middle {
    left: 50%;
    top: calc((var(--top) + 100% - var(--base)) / 2);
    translate: -50% -50%;
    width: min(17vw, calc((100dvh - var(--top) - var(--base)) / 3.2), 165px);
  }
  .swept {
    animation: sweep 0.32s ease-in forwards;
  }
  @keyframes sweep {
    to {
      translate: var(--to);
      scale: 0.17;
      rotate: 14deg;
    }
  }
  .auction {
    left: 50%;
    translate: -50% 0;
    width: max-content;
    position: relative;
  }
  h2 {
    font: clamp(38px, 8dvh, 78px)/1.15 var(--hand);
    rotate: -3deg;
  }
  .auction p {
    max-width: min(50vw, 380px);
    margin-inline: auto;
    overflow-wrap: anywhere;
    font-weight: 600;
    margin-top: 6px;
  }
  .options {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: clamp(0px, 1vw, 20px);
    margin-top: clamp(10px, 3dvh, 35px);
  }
  button {
    cursor: pointer;
    border: 0;
    background: none;
    color: inherit;
    padding: 0;
    touch-action: manipulation;
  }
  .options button {
    min-width: 44px;
    min-height: 48px;
    font-weight: 700;
    font-size: clamp(21px, 4dvh, 36px);
  }
  .options button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .options .pass {
    margin-right: clamp(6px, 2vw, 36px);
    text-decoration: underline;
    text-underline-offset: 5px;
  }
  .options .choose {
    color: #ffdb89;
    border-bottom: 3px solid;
    min-width: 3.9em;
  }
  .options .choose:has(svg) {
    display: grid;
    justify-items: center;
    min-width: 3.35em;
    border: none;
    font-size: clamp(17px, 3dvh, 26px);
  }
  .pip {
    width: 1.55em;
    height: 1.55em;
  }
  .status {
    left: 50%;
    translate: -50% 0;
    bottom: var(--held);
    width: 65%;
    font-size: clamp(18px, 3.7dvh, 35px);
    font-weight: 800;
    line-height: 1.15;
  }
  .contract {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.35em;
    font-size: 0.74em;
    font-weight: 600;
    color: #ffdc90;
    margin-bottom: 3px;
  }
  .contract span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 42%;
  }
  .warning {
    color: #ffdf95;
    font-size: 0.86em;
  }
  .hand {
    bottom: 0;
    height: var(--held);
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .hand li {
    position: absolute;
    height: calc(var(--paper) * 1.4);
  }
  .hand button {
    position: relative;
    display: block;
    width: 100%;
    height: 100%;
    cursor: default;
  }
  .hand .upper button {
    height: var(--pitch);
  }
  .hand span {
    position: absolute;
    left: 0;
    top: 0;
    width: var(--paper);
    rotate: var(--angle);
    transform-origin: 50% 48%;
    pointer-events: none;
    filter: drop-shadow(-1px 1px 1px #09242088);
    transition: translate var(--motion-duration);
  }
  .hand .illegal span {
    filter: brightness(0.73);
    translate: 0 3px;
  }
  .hand button[aria-disabled='false'],
  .hand .illegal {
    cursor: pointer;
  }
  .hand button:focus-visible {
    outline: none;
    box-shadow: none;
  }
  .hand button:focus-visible span {
    outline: 3px solid var(--focus);
    translate: 0 -9px;
  }
  @media (hover: hover) {
    .hand button[aria-disabled='false']:hover span {
      translate: 0 -9px;
    }
  }
  @media (max-height: 500px) and (orientation: landscape) {
    .cloth {
      --top: 58px;
      --base: calc(var(--held) + 52px);
      --fan: 65px;
    }
    .far {
      top: 10px;
    }
    .round {
      top: 22px;
    }
    .sheet {
      top: 10px;
    }
    .near {
      bottom: calc(var(--held) + 8px);
    }
    .status {
      font-size: 18px;
    }
    .contract {
      font-size: 15px;
    }
    .options {
      margin-top: 6px;
    }
    h2 {
      font-size: 32px;
    }
    .auction p {
      margin-top: 0;
    }
  }
  @media (orientation: portrait), (max-width: 659px) and (min-height: 501px) {
    .cloth {
      --fan: min(23vw, 11dvh);
      --top: calc(var(--fan) * 1.25 + 123px);
      --base: calc(var(--held) + 74px);
      --back: clamp(15px, 4.7vw, 28px);
      font-size: clamp(14px, 4vw, 22px);
    }
    .round {
      /* Under the menu and the chat. */
      top: 55px;
      left: 4%;
      line-height: 1.2;
      text-align: left;
    }
    .sheet {
      width: 30%;
      top: 14px;
      right: 3%;
    }
    .far {
      grid-auto-flow: row;
      gap: 1px;
      top: 12px;
    }
    .left,
    .right {
      top: calc(var(--fan) * 0.6 + 46px);
      translate: -50% 0;
    }
    .left {
      left: 16%;
    }
    .right {
      left: 84%;
    }
    .left.shows,
    .right.shows {
      translate: none;
    }
    .left.shows {
      left: 4%;
      justify-items: start;
    }
    .right.shows {
      left: auto;
      right: 4%;
      justify-items: end;
    }
    .seat b {
      max-width: 30vw;
    }
    .said {
      font-size: clamp(21px, 6vw, 38px);
    }
    .packet {
      font-size: 1.05em;
    }
    .near {
      bottom: calc(var(--held) + 13px);
      left: 11%;
    }
    .near .packet {
      display: grid;
      gap: 5px;
    }
    .status {
      font-size: clamp(18px, 5vw, 28px);
      width: 76%;
      left: 54%;
      bottom: calc(var(--held) + 6px);
    }
    .contract {
      font-size: 0.83em;
    }
    .middle {
      width: min(28vw, calc((100dvh - var(--top) - var(--base)) / 3.15));
    }
    .options button {
      font-size: 22px;
    }
    .options .choose:has(svg) {
      font-size: 18px;
    }
    h2 {
      font-size: clamp(34px, 6.5dvh, 60px);
    }
    .options {
      margin-top: 12px;
    }
  }
  @media (max-width: 659px) and (min-height: 501px) and (max-height: 675px) {
    .cloth {
      --fan: 58px;
      --top: 188px;
      --base: calc(var(--held) + 62px);
    }
    .left,
    .right {
      top: 90px;
    }
    .round {
      top: 53px;
    }
    .options {
      margin-top: 6px;
    }
  }
  @media (orientation: landscape) and (max-width: 659px) and (max-height: 500px) {
    .cloth {
      --top: 48px;
      --base: calc(var(--held) + 40px);
      --fan: 48px;
      --back: 14px;
      font-size: 14px;
    }
    .round {
      left: 112px;
      top: 16px;
    }
    .sheet {
      width: 112px;
    }
    .left,
    .right {
      top: 31%;
    }
    .near {
      left: 10%;
      bottom: 9%;
    }
    .near .packet {
      display: grid;
    }
    .status {
      font-size: 16px;
    }
    .contract {
      font-size: 13px;
    }
    .auction {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0 10px;
      max-width: 56vw;
    }
    .auction p {
      max-width: 28vw;
      font-size: 13px;
    }
    .options {
      margin-top: 0;
    }
    .options button,
    .options .choose:has(svg) {
      font-size: 16px;
      min-height: 44px;
    }
    h2 {
      font-size: 21px;
    }
  }
</style>
