<script lang="ts">
  import {
    inCheck,
    legalActions,
    startPosition,
    type ChessAction,
    type ChessEvent,
    type ChessView,
    type Move,
    type Promotion,
  } from '@masa/game-chess';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog } from '@masa/ui/components';
  import { chessSymbol, chessSymbols } from '../../art/chess';
  import ChessBoard from '../../art/ChessBoard.svelte';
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
  import { follow, writeMove } from './notation';

  let {
    view,
    seat,
    names,
    act,
    busy,
    events,
    shared = false,
    onshown,
  }: TableProps<ChessView, ChessAction, ChessEvent> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const prefix = $props.id();
  const kinds: Readonly<Record<string, MessageKey>> = {
    p: 'chessPawn',
    n: 'chessKnight',
    b: 'chessBishop',
    r: 'chessRook',
    q: 'chessQueen',
    k: 'chessKing',
  };
  const nameOf = (piece: string) => t(kinds[piece.toLowerCase()]!);

  let root = $state<HTMLElement>();
  let pieces = $state.raw<Piece[]>([]);
  let moving = $state<number | null>(null);
  let gone = $state.raw<number[]>([]);
  let picked = $state<number | null>(null);
  let last = $state.raw<number[]>([]);
  let promoting = $state.raw<Move | null>(null);
  let sending = $state(false);
  /** Moves this table has seen, with the ply they were played at. */
  let written = $state.raw<{ white: boolean; text: string }[]>([]);

  async function animate({
    event: { action },
    before,
    after,
  }: {
    event: ChessEvent;
    before: ChessView;
    after: ChessView;
  }): Promise<void> {
    if (action.type !== 'move') return;
    const { from, to } = action;
    picked = null;
    const kind = before.board[from]!.toLowerCase();
    const moves: [number, number][] = [[from, to]];
    // Castling: the rook goes to the other side of the king.
    if (kind === 'k' && Math.abs(from - to) === 2)
      moves.push(to > from ? [to + 1, to - 1] : [to - 2, to + 1]);
    // En passant: the taken pawn stands beside, not on the target square.
    const passed =
      kind === 'p' && from % 8 !== to % 8 && before.board[to] === '.';
    const victim = passed ? (from >> 3) * 8 + (to % 8) : to;
    if (before.board[victim] !== '.') {
      gone = [victim];
      // The mover arrives on the same square; it must not fade with its victim.
      const target = pieces.find(({ square }) => square === victim)!;
      pieces = [
        ...pieces.filter((piece) => piece !== target),
        { ...target, square: victim },
      ];
    }
    const runner = pieces.find(({ square }) => square === from)!;
    moving = runner.id;
    await pause(140);
    playSound(gone.length > 0 ? 'capture' : 'piece', 0.18);
    pieces = piecesOf(after.board, pieces, moves);
    gone = [];
    await pause(240);
    moving = null;
    last = [from, to];
    written = [
      ...written,
      {
        white: before.turn === 0,
        text: writeMove(before, after, action, t('chessLetters')),
      },
    ];
  }

  // svelte-ignore state_referenced_locally
  const play = new Playback<ChessView, ChessEvent>(view, events, {
    reduce: follow,
    animate,
    reset: (now) => {
      pieces = piecesOf(now.board);
      picked = null;
      written = [];
      last = [];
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
  const actions = $derived(free ? legalActions(now) : []);
  const moves = $derived(
    actions.flatMap((action) => (action.type === 'move' ? [action] : [])),
  );
  const canClaim = $derived(
    actions.some((action) => action.type === 'claim-draw'),
  );
  const checked = $derived(inCheck(now));
  const choices = $derived(
    new Map(
      moves.map(({ from }) => [
        from,
        t('boardPickUp', {
          piece: nameOf(now.board[from]!),
          square: squareName(from),
        }),
      ]),
    ),
  );
  const targets = $derived(
    [
      ...new Set(
        moves.filter(({ from }) => from === picked).map(({ to }) => to),
      ),
    ].map((square) => {
      const capture = now.board[square] !== '.' || square === now.ep;
      return {
        square,
        capture: now.board[square] !== '.',
        label: t(capture ? 'boardCaptureOn' : 'boardMoveTo', {
          square: squareName(square),
        }),
      };
    }),
  );

  /** What each side has lost against the start position, cheapest first. */
  function lost(owner: 0 | 1): string[] {
    const order = owner === 0 ? 'PNBRQ' : 'pnbrq';
    return [...order].flatMap((kind) => {
      const count = (board: string) =>
        [...board].filter((piece) => piece === kind).length;
      return Array.from(
        { length: Math.max(0, count(startPosition.board) - count(now.board)) },
        () => kind,
      );
    });
  }
  /** Rows of the move list: number, White, Black. */
  const rows = $derived.by(() => {
    const list: { white: string; black: string }[] = [];
    for (const { white, text } of written)
      if (white) list.push({ white: text, black: '' });
      else if (list.length === 0) list.push({ white: '…', black: text });
      else list[list.length - 1]!.black = text;
    return list.map((row, i) => ({ ...row, number: i + 1 })).slice(-4);
  });
  const headline = $derived(
    mine && !shared ? t('turnYou') : t('turnOf', { player: names[now.turn]! }),
  );

  $effect(() => {
    if (promoting) return;
    if (targets.length > 0) offerFocus(root, '[data-target]');
    else if (choices.size > 0) offerFocus(root, '.piece[role=button]');
  });

  async function send(action: ChessAction): Promise<void> {
    sending = true;
    promoting = null;
    await act(action);
    sending = false;
  }
  function press(square: number): void {
    if (!free) return;
    const move = moves.find(({ from, to }) => from === picked && to === square);
    if (!move) picked = picked === square ? null : square;
    else if (move.promotion) promoting = { from: move.from, to: move.to };
    else void send(move);
  }
  const promotions: readonly Promotion[] = ['q', 'r', 'b', 'n'];
</script>

{#snippet person(owner: 0 | 1)}
  {const taken = $derived(lost(owner === 0 ? 1 : 0))}
  <section class="person">
    <h2>{shortName(names[owner]!, 14)}</h2>
    <div
      class="taken"
      role={taken.length > 0 ? 'img' : undefined}
      aria-label={taken.length > 0
        ? t('chessTaken', { pieces: taken.map(nameOf).join(', ') })
        : undefined}
    >
      {#each taken as piece, i (i)}
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <use href="#{chessSymbol(prefix, piece)}" />
        </svg>
      {/each}
    </div>
  </section>
{/snippet}

<svg class="sr-only" aria-hidden="true">
  <defs>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
    {@html chessSymbols(prefix)}
  </defs>
</svg>

<DuelLayout bind:root>
  {#snippet far()}{@render person(ownSide === 0 ? 1 : 0)}{/snippet}
  {#snippet board()}
    <ChessBoard
      {pieces}
      {choices}
      {picked}
      {targets}
      {moving}
      {last}
      taken={gone}
      check={checked && !play.moving
        ? now.board.indexOf(now.turn === 0 ? 'K' : 'k')
        : null}
      flip={ownSide === 1}
      narrow={narrow.current}
      label={t('chessBoard')}
      onsquare={press}
    />
  {/snippet}
  {#snippet middle()}
    <p class="turn" data-testid="turn">{headline}</p>
    {#if checked && !now.end}<p class="hint">{t('chessCheck')}</p>{/if}
    <DrawOffer
      offer={now.offer}
      {seat}
      {names}
      disabled={busy || sending}
      onaccept={() => send({ type: 'accept-draw' })}
    />
    {#if canClaim}
      <p class="hint">{t('chessCanClaim')}</p>
      <Button testId="chess-claim" onclick={() => send({ type: 'claim-draw' })}>
        {t('chessClaimDraw')}
      </Button>
    {/if}
    {#if rows.length > 0}
      <ol class="moves" aria-label={t('chessMoves')}>
        {#each rows as row, i (row.number)}
          <li>
            <span>{row.number}.</span>
            <b class={{ latest: i === rows.length - 1 && !row.black }}>
              {row.white}
            </b>
            <b class={{ latest: i === rows.length - 1 && row.black }}>
              {row.black}
            </b>
          </li>
        {/each}
      </ol>
    {/if}
    <p class="sr-only" aria-live="polite">
      {written.at(-1)?.text}
      {headline}
      {checked ? t('chessCheck') : ''}
    </p>
  {/snippet}
  {#snippet near()}{@render person(ownSide === 0 ? 0 : 1)}{/snippet}
</DuelLayout>

<Dialog
  open={promoting !== null}
  title={t('chessPromote')}
  closeLabel={t('actionClose')}
  testId="promotion-dialog"
  onclose={() => (promoting = null)}
>
  <div class="promotions">
    {#each promotions as promotion (promotion)}
      <button
        type="button"
        data-testid="promote-{promotion}"
        onclick={() => send({ type: 'move', ...promoting!, promotion })}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <use
            href="#{chessSymbol(
              prefix,
              now.turn === 0 ? promotion.toUpperCase() : promotion,
            )}"
          />
        </svg>
        {nameOf(promotion)}
      </button>
    {/each}
  </div>
</Dialog>

<style>
  h2 {
    font-size: 26px;
    white-space: nowrap;
  }
  .taken {
    display: flex;
    min-height: 34px;
    margin: 4px 0 0 -6px;
  }
  .taken svg {
    flex: none;
    width: 34px;
    height: 34px;
    margin-right: -16px;
  }
  .turn {
    font-weight: 800;
    font-stretch: 88%;
    font-size: 32px;
    line-height: 1.08;
    overflow-wrap: anywhere;
  }
  .hint {
    margin: 6px 0;
    font-size: 18px;
    font-weight: 600;
  }
  .moves {
    margin-top: 18px;
    font-size: 18px;
  }
  .moves li {
    display: grid;
    grid-template-columns: 34px 76px 76px;
    min-height: 29px;
  }
  .moves b {
    font-weight: 600;
  }
  .moves .latest {
    text-decoration: underline;
    text-decoration-color: #e2b93b;
    text-decoration-thickness: 3px;
    text-underline-offset: 5px;
  }
  .promotions {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }
  .promotions button {
    padding: 6px 2px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: #7896a8;
    color: var(--ink);
    font-weight: 700;
    cursor: pointer;
  }
  .promotions button:hover {
    background: #eef0e6;
  }
  .promotions svg {
    width: 100%;
  }
  @media (orientation: portrait) {
    .person {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    h2 {
      font-size: 22px;
    }
    .taken {
      margin: 0 12px 0 0;
    }
    .turn {
      font-size: 28px;
    }
    .moves {
      margin-top: 10px;
    }
  }
</style>
