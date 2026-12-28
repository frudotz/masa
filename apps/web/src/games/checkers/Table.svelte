<script lang="ts">
  import {
    checkers,
    legalActions,
    type CheckersAction,
    type CheckersEvent,
    type CheckersView,
    type Path,
  } from '@masa/game-checkers';
  import type { MessageKey } from '@masa/i18n';
  import { discArt } from '../../art/checkers';
  import CheckersBoard from '../../art/CheckersBoard.svelte';
  import { shortName } from '../../art/draw';
  import { piecesOf, squareName, type Piece } from '../../art/squares';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { playSound } from '../../lib/sound';
  import DrawOffer from '../DrawOffer.svelte';
  import DuelLayout from '../DuelLayout.svelte';
  import { offerFocus } from '../hands';
  import { narrow } from '../media.svelte';
  import { pause, Playback } from '../playback.svelte';
  import type { TableProps } from '../types';
  import Taken from './Taken.svelte';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<CheckersView, CheckersAction, CheckersEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  let root = $state<HTMLElement>();
  let pieces = $state.raw<Piece[]>([]);
  let moving = $state<number | null>(null);
  let taken = $state.raw<number[]>([]);
  let picked = $state<number | null>(null);
  let last = $state.raw<{ seat: number; path: Path } | null>(null);
  let sending = $state(false);

  /** The piece a leg jumps over: the only one standing between its ends. */
  function jumped(board: string, from: number, to: number): number | null {
    const step = (from >> 3 === to >> 3 ? 1 : 8) * Math.sign(to - from);
    for (let at = from + step; at !== to; at += step)
      if (board[at] !== '.') return at;
    return null;
  }
  const legsOf = (path: Path) =>
    path.slice(1).map((to, i) => [path[i]!, to] as const);
  const takenBy = (board: string, path: Path): number[] =>
    legsOf(path).flatMap(([from, to]) => jumped(board, from, to) ?? []);

  async function animate({
    event: { action, seat: owner },
    before,
    after,
  }: {
    event: CheckersEvent;
    before: CheckersView;
    after: CheckersView;
  }): Promise<void> {
    if (action.type !== 'move') return;
    const { path } = action;
    picked = null;
    const runner = pieces.find(({ square }) => square === path[0])!;
    moving = runner.id;
    let at = path[0]!;
    for (const [from, to] of legsOf(path)) {
      pieces = pieces.map((piece) =>
        piece.id === runner.id ? { ...piece, square: to } : piece,
      );
      const victim = jumped(before.board, from, to);
      if (victim !== null) taken = [...taken, victim];
      // It lands at the end of its glide.
      playSound(victim === null ? 'piece' : 'capture', 0.22);
      at = to;
      await pause(300);
    }
    pieces = piecesOf(after.board, pieces, [[at, at]]);
    taken = [];
    moving = null;
    last = { seat: owner, path };
  }

  // svelte-ignore state_referenced_locally
  const play = new Playback<CheckersView, CheckersEvent>(view, events, {
    reduce: (now, event) => checkers.reduceView(now, event, 0),
    animate,
    reset: (now) => {
      pieces = piecesOf(now.board);
      picked = null;
    },
    onshown,
  });
  // svelte-ignore state_referenced_locally
  pieces = piecesOf(view.board);
  $effect(() => play.sync(view, events));

  const now = $derived(play.shown);
  const ownSide = $derived(shared ? 0 : (seat ?? 0));
  const mine = $derived(
    seat !== null && now.turn === seat && !now.end && !play.moving,
  );
  const free = $derived(mine && !busy && !sending);
  const paths = $derived(
    free
      ? legalActions(now).flatMap((action) =>
          action.type === 'move' ? [action.path] : [],
        )
      : [],
  );
  const prize = $derived(
    paths.length > 0 ? takenBy(now.board, paths[0]!).length : 0,
  );
  const kind = (square: number) =>
    now.board[square] === now.board[square]?.toUpperCase()
      ? t('checkersKing')
      : t('checkersMan');
  const choices = $derived(
    new Map(
      paths.map(([from]) => [
        from!,
        t('boardPickUp', { piece: kind(from!), square: squareName(from!) }),
      ]),
    ),
  );
  /* Different chains can end on the same square and take the same number; the first one counts. */
  const ways = $derived(
    paths.filter(
      (path, i) =>
        path[0] === picked &&
        paths.findIndex(
          (other) => other[0] === picked && other.at(-1) === path.at(-1),
        ) === i,
    ),
  );
  const targets = $derived(
    ways.map((path) => ({
      square: path.at(-1)!,
      capture: prize > 0,
      label: t(prize > 0 ? 'boardCaptureOn' : 'boardMoveTo', {
        square: squareName(path.at(-1)!),
      }),
    })),
  );

  const lost = (owner: 0 | 1) =>
    16 -
    [...now.board].filter((piece) => piece.toLowerCase() === 'wb'[owner])
      .length;
  const headline = $derived(
    mine && !shared ? t('turnYou') : t('turnOf', { player: names[now.turn]! }),
  );
  const hint = $derived.by(() => {
    if (play.moving) return '';
    if (mine && prize > 1) return t('checkersMustTakeMany', { count: prize });
    if (mine && prize === 1) return t('checkersMustTake');
    if (!last) return '';
    return t('boardPlayed', {
      player: names[last.seat]!,
      from: squareName(last.path[0]!),
      to: squareName(last.path.at(-1)!),
    });
  });

  $effect(() => {
    if (targets.length > 0) offerFocus(root, '[data-target]');
    else if (choices.size > 0) offerFocus(root, '.piece[role=button]');
  });

  async function send(action: CheckersAction): Promise<void> {
    sending = true;
    await act(action);
    sending = false;
  }
  function press(square: number): void {
    if (!free) return;
    const way = ways.find((path) => path.at(-1) === square);
    if (way) void send({ type: 'move', path: way });
    else picked = picked === square ? null : square;
  }
</script>

{#snippet person(owner: 0 | 1)}
  <section class="person">
    <h2>
      <svg viewBox="-42 -50 84 92" aria-hidden="true">
        <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
        {@html discArt(owner === 0 ? 'w' : 'b')}
      </svg>
      {shortName(names[owner]!, 14)}
    </h2>
    {#if lost(owner === 0 ? 1 : 0) > 0}
      {const count = $derived(lost(owner === 0 ? 1 : 0))}
      <Taken
        piece={owner === 0 ? 'b' : 'w'}
        {count}
        label={t('boardTaken', { player: names[owner]!, count })}
      />
    {/if}
  </section>
{/snippet}

<DuelLayout bind:root>
  {#snippet ground()}
    <svg
      class="marble"
      viewBox="0 0 1280 800"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <g fill="none" stroke="#a9b0ab" stroke-linecap="round">
        <path
          d="M-20 610C90 560 120 480 210 430S330 260 420 190 520 40 640-20"
          stroke-width="3"
          opacity=".55"
        />
        <path
          d="M210 430C250 500 230 560 300 640S330 760 390 830"
          stroke-width="1.6"
          opacity=".6"
        />
        <path
          d="M880 830C930 700 1010 690 1060 590S1160 480 1300 450"
          stroke-width="2.6"
          opacity=".55"
        />
        <path
          d="M1060 590C1040 500 1100 420 1090 330S1180 160 1190-20"
          stroke-width="1.5"
          opacity=".6"
        />
        <path
          d="M-10 210C60 220 110 170 150 90S240 20 250-20"
          stroke-width="1.5"
          opacity=".5"
        />
      </g>
    </svg>
  {/snippet}
  {#snippet far()}{@render person(ownSide === 0 ? 1 : 0)}{/snippet}
  {#snippet board()}
    <CheckersBoard
      {pieces}
      {choices}
      {picked}
      {targets}
      {taken}
      {moving}
      ringed={prize > 0 && picked === null}
      routes={prize > 0 ? ways : []}
      doomed={prize > 0
        ? [...new Set(ways.flatMap((path) => takenBy(now.board, path)))]
        : []}
      last={last ? [last.path[0]!, last.path.at(-1)!] : []}
      flip={ownSide === 1}
      narrow={narrow.current}
      label={t('checkersBoard')}
      onsquare={press}
    />
  {/snippet}
  {#snippet middle()}
    <p class="turn" data-testid="turn">{headline}</p>
    <p class="hint">{hint}</p>
    <DrawOffer
      offer={now.offer}
      {seat}
      {names}
      disabled={busy || sending}
      onaccept={() => send({ type: 'accept-draw' })}
    />
    <p class="sr-only" aria-live="polite">{headline}. {hint}</p>
  {/snippet}
  {#snippet near()}{@render person(ownSide === 0 ? 0 : 1)}{/snippet}
</DuelLayout>

<style>
  .marble {
    position: fixed;
    inset: 0;
    z-index: -1;
    width: 100%;
    height: 100%;
  }
  .person {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 26px;
  }
  h2 svg {
    flex: none;
    width: 34px;
    overflow: visible;
  }
  .turn {
    font-weight: 800;
    font-stretch: 88%;
    font-size: 32px;
    line-height: 1.08;
    overflow-wrap: anywhere;
  }
  .hint {
    margin-top: 6px;
    font-size: 18px;
    line-height: 1.35;
  }
  @media (orientation: portrait) {
    .person {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
    }
    h2 {
      font-size: 22px;
      white-space: nowrap;
    }
    .turn {
      font-size: 28px;
    }
  }
</style>
