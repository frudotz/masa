<script lang="ts">
  import RoomChat from '../components/RoomChat.svelte';
  import { untrack } from 'svelte';
  import { get } from 'svelte/store';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog, Notice, ToggleField } from '@masa/ui/components';
  import { GAME_CATALOG, getGameById, hasTiles } from '../catalog/games';
  import ConnectionNote from '../components/ConnectionNote.svelte';
  import RulesDialog from '../components/RulesDialog.svelte';
  import type { MatchFrame } from '../games/feed';
  import { finishSession, session } from '../games/session';
  import type { ActResult, GameUi } from '../games/types';
  import {
    enterLocalTable,
    leaveLocal,
    leaveRoom,
    noticeAction,
    resumeRoom,
    seatOnline,
  } from '../lib/connection/play';
  import {
    actMessage,
    brokenOff,
    connectionNotice,
    type NoticeAction,
  } from '../lib/connection/status';
  import {
    localRuntime,
    localTable,
    onlineTable,
    removalConsent,
    toastController,
  } from '../lib/connection/store';
  import { clockTime } from '../lib/dom';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';
  import { playSound } from '../lib/sound';

  interface Props {
    gameId: string;
    /** Set for a match in a room. */
    roomId: string | null;
  }

  let { gameId, roomId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const game = $derived(getGameById(gameId) ?? GAME_CATALOG[0]!);
  const match = $derived(
    $session?.gameId === gameId && $session.room === roomId ? $session : null,
  );
  const table = $derived(roomId === null ? $localTable : $onlineTable);
  const mine = $derived(roomId !== null && table?.room?.room === roomId);
  const notice = $derived(
    table && (roomId === null ? match : mine)
      ? connectionNotice(
          table,
          (at) => clockTime(at, $preferences.locale),
          $removalConsent,
        )
      : null,
  );
  /* A match over the relay plays like any other: it is said once and covers no board. */
  const relayed = $derived(notice?.id === 'relay');

  let ui = $state.raw<GameUi | null>(null);
  let failed = $state(false);
  let frame = $state.raw<MatchFrame | null>(null);
  let dialog = $state<'menu' | 'rules' | 'resign' | 'leave' | null>(null);
  let shownRevision = $state(0);
  let ending = false;
  let closed = false;
  $effect(() => () => {
    closed = true;
  });

  // The address was opened directly, or the page was reloaded.
  $effect(() => {
    const room = roomId;
    const id = gameId;
    untrack(() => {
      if (room === null) {
        if (!match) void enterLocalTable(id);
      } else if (!mine) {
        const origin = get(router).current;
        void resumeRoom(room)
          .catch(() => false)
          .then((found) => {
            if (!found && get(router).current === origin)
              router.navigate(`/room/${room}`);
          });
      }
    });
  });

  // The room decides which match lies on the table.
  $effect(() => {
    if (!mine || !table) return;
    const room = table.room!;
    if (table.view && room.match && table.game) {
      if (table.game !== gameId)
        router.navigate(`/table/${table.game}?room=${roomId}`);
      else {
        const now = table;
        untrack(() => void seatOnline(now));
      }
    } else if (
      room.matchStatus === 'lobby' &&
      table.game &&
      room.service?.state !== 'stopped'
    )
      router.navigate(`/room/${roomId}`);
  });

  $effect(() => {
    if (relayed)
      untrack(() => toastController.push(t('connRelayDetail'), 'info'));
  });

  async function load(): Promise<void> {
    failed = false;
    try {
      ui = await game.loadUi();
    } catch {
      failed = true;
    }
  }
  $effect(() => void load());

  $effect(() => {
    if (!match) return;
    ending = false;
    frame = null;
    const { feed } = match;
    return untrack(() =>
      feed.subscribe((next) => {
        frame = next;
        finishWhenShown();
      }),
    );
  });
  // A board that loads after its match is already over.
  $effect(() => {
    if (ui) untrack(finishWhenShown);
  });

  function onshown(revision: number): void {
    shownRevision = revision;
    match?.feed.shown(revision);
    finishWhenShown();
  }

  /** The last move stays on the board for a moment before the score paper comes. */
  function finishWhenShown(): void {
    if (!ui || !match || !frame || ending) return;
    const now = get(match.room === null ? localTable : onlineTable);
    if (!now) return;
    // A match in a room can also end without anything changing on the board.
    const broken = match.room === null ? null : brokenOff(now);
    const outcome =
      ui.outcome(frame.view) ??
      (broken && { winners: [], draw: false, reason: broken.reason });
    if (!outcome) return;
    if (shownRevision < (frame.events.at(-1)?.revision ?? 0)) return;
    ending = true;
    playSound('end', 0.5);
    const playing = match;
    const { view, seat } = frame;
    setTimeout(
      () => {
        if ($session !== playing) return;
        const { key, names, shared, room } = playing;
        const last = get(room === null ? localTable : onlineTable)!;
        finishSession({
          key,
          gameId,
          names,
          shared,
          room,
          seat,
          view,
          outcome,
          wins: last.wins,
        });
        router.navigate('/result');
      },
      $preferences.reducedMotion ? 60 : 1500,
    );
  }

  async function act(intent: unknown): Promise<ActResult> {
    if (!match) {
      toastController.push(t(actMessage('busy')), 'warn');
      return { ok: false, code: 'busy' };
    }
    const answer = await match.feed.act(intent);
    if (!answer.ok) toastController.push(t(actMessage(answer.code)), 'warn');
    return answer;
  }

  async function resign(): Promise<void> {
    dialog = null;
    // After a reload the table takes a moment to open and to find the others. The choice is made, so
    // it waits, but only for this match.
    // Only in a room: on one device somebody else may have the table by then.
    const room = roomId;
    let from = match;
    for (let tries = 0; room !== null && tries < 60; tries++) {
      if (from) {
        const answer = await from.feed.act({ type: 'resign' });
        if (answer.ok || match !== from) return;
        if (answer.code !== 'busy') break;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
      if (closed || roomId !== room) return;
      if (from && match !== from) return;
      from = match;
    }
    await act({ type: 'resign' });
  }

  async function offerDraw(): Promise<void> {
    dialog = null;
    if ((await act({ type: 'offer-draw' })).ok)
      toastController.push(t('tableDrawOffered'), 'info');
  }

  function onaction(action: NoticeAction): void {
    if (roomId !== null) void noticeAction(action);
    else void localRuntime().then((runtime) => runtime.retryConnection());
  }

  /* Several people on one device: everything is shown, then the table is covered until the next
     one has the device in hand. */
  const cover = $derived(
    roomId === null &&
      match !== null &&
      !!$localTable?.handoff &&
      !!frame &&
      shownRevision >= (frame.events.at(-1)?.revision ?? 0)
      ? $localTable.names[$localTable.turn ?? 0]!
      : null,
  );
  const reveal = () => void localRuntime().then((runtime) => runtime.reveal());

  const leave = () => (roomId === null ? leaveLocal() : leaveRoom());
</script>

<svelte:head><title>{t(game.nameKey)} · masa</title></svelte:head>

{#if mine}<RoomChat playing />{/if}
<div class="screen" data-testid="screen-table">
  <h1 class="sr-only">{t(game.nameKey)}</h1>
  {#if notice?.id !== 'out'}
    <button
      type="button"
      class="menu-button"
      aria-label={t('tableMenu')}
      data-testid="table-menu"
      onclick={() => (dialog = 'menu')}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M2 5h20M2 12h20M2 19h20"
          stroke="currentColor"
          stroke-width="3"
          stroke-linecap="round"
        />
      </svg>
    </button>
  {/if}

  {#if notice?.id === 'out'}
    <div class="wait" data-testid="table-note" data-status="out">
      <ConnectionNote {notice} {onaction} />
    </div>
  {:else if failed}
    <div class="wait">
      <Notice title={t('tableLoadError')} role="alert">
        {#snippet actions()}
          <Button onclick={load}>{t('actionRetry')}</Button>
        {/snippet}
      </Notice>
    </div>
  {:else if ui && match && frame}
    {const { Table } = $derived(ui)}
    {#key match}
      <div inert={cover !== null}>
        <Table
          view={frame.view}
          seat={frame.seat}
          names={match.names}
          events={frame.events}
          past={frame.past}
          busy={frame.busy}
          shared={match.shared}
          local={roomId === null}
          {act}
          {onshown}
        />
      </div>
    {/key}
    {#if cover !== null}
      <section
        class="cover"
        data-testid="handoff"
        {@attach (node) => node.querySelector('button')?.focus()}
      >
        <h2 role="status">{t('handoffTitle', { player: cover })}</h2>
        <p>
          {t(hasTiles(gameId) ? 'handoffBody' : 'handoffCardsBody', {
            player: cover,
          })}
        </p>
        <Button variant="main" big testId="handoff-open" onclick={reveal}>
          {t(hasTiles(gameId) ? 'handoffOpen' : 'handoffCardsOpen')}
        </Button>
      </section>
    {/if}
  {:else}
    <p class="wait" role="status">{t('tableLoading')}</p>
  {/if}

  {#if notice && notice.id !== 'out' && !relayed}
    <div class="note" data-testid="table-note" data-status={notice.id}>
      <ConnectionNote {notice} {onaction} />
    </div>
  {/if}
</div>

<Dialog
  open={dialog === 'menu'}
  title={t(game.nameKey)}
  closeLabel={t('actionClose')}
  testId="table-menu-dialog"
  onclose={() => (dialog = null)}
>
  <ul class="menu">
    <li>
      <button
        type="button"
        data-testid="menu-rules"
        onclick={() => (dialog = 'rules')}
      >
        {t('navRules')}
      </button>
    </li>
    <li>
      <ToggleField
        id="menu-sound"
        label={t('tableSound')}
        checked={$preferences.soundEnabled}
        testId="menu-sound"
        onchange={(on) => preferences.setSoundEnabled(on)}
      />
    </li>
    <li>
      <ToggleField
        id="menu-motion"
        label={t('tableReducedMotion')}
        checked={$preferences.reducedMotion}
        testId="menu-motion"
        onchange={(on) => preferences.setReducedMotion(on)}
      />
    </li>
    {#if game.drawOffers}
      <li>
        <button type="button" data-testid="menu-draw" onclick={offerDraw}>
          {t('tableOfferDraw')}
        </button>
      </li>
    {/if}
    <li>
      <button
        type="button"
        data-testid="menu-resign"
        onclick={() => (dialog = 'resign')}
      >
        {t('tableResign')}
      </button>
    </li>
    <li>
      <button
        type="button"
        data-testid="menu-leave"
        onclick={() => (dialog = 'leave')}
      >
        {t('tableLeave')}
      </button>
    </li>
    <li>
      <button
        type="button"
        data-testid="menu-resume"
        onclick={() => (dialog = null)}
      >
        {t('tableResume')}
      </button>
    </li>
  </ul>
</Dialog>

<RulesDialog
  {game}
  rules={table?.game === gameId ? table.rules : null}
  open={dialog === 'rules'}
  onclose={() => (dialog = null)}
/>

<Dialog
  open={dialog === 'resign' || dialog === 'leave'}
  title={dialog === 'leave' ? t('tableLeaveTitle') : t('tableResignTitle')}
  closeLabel={t('actionClose')}
  testId="table-confirm-dialog"
  onclose={() => (dialog = null)}
>
  <p>{dialog === 'leave' ? t('tableLeaveBody') : t('tableResignBody')}</p>
  {#snippet actions()}
    <Button
      variant="main"
      testId="confirm-yes"
      onclick={dialog === 'leave' ? leave : resign}
    >
      {dialog === 'leave' ? t('tableLeave') : t('tableResign')}
    </Button>
    <Button testId="confirm-no" onclick={() => (dialog = null)}>
      {t('tableResume')}
    </Button>
  {/snippet}
</Dialog>

<style>
  .screen {
    position: relative;
  }
  .wait[data-status='out'] {
    padding: 20px;
  }
  .cover {
    position: fixed;
    inset: 0;
    z-index: 4;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 14px;
    padding: 64px 24px 24px;
    background: var(--ground);
    text-align: center;
  }
  .cover h2 {
    font-size: clamp(34px, 8vmin, 64px);
    overflow-wrap: anywhere;
  }
  .cover p {
    max-width: 34ch;
    margin-bottom: 10px;
    font-size: 20px;
  }
  .menu-button {
    position: absolute;
    top: 10px;
    left: 10px;
    z-index: 5;
    width: 48px;
    height: 48px;
    padding: 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    cursor: pointer;
  }
  .menu-button:hover {
    background: rgb(0 0 0 / 0.1);
  }
  .wait {
    display: grid;
    place-content: center;
    min-height: 100dvh;
    font-weight: 700;
    font-size: 20px;
  }
  /* A strip of paper across the lower edge; the board stays in sight. */
  .note {
    --text: var(--ink);
    --focus: var(--ink);
    --focus-halo: #fff;
    position: fixed;
    bottom: 14px;
    left: 50%;
    z-index: 10;
    width: min(560px, 100vw - 28px);
    padding: 6px 20px;
    translate: -50% 0;
    background: var(--paper);
    color: var(--ink);
    box-shadow: 0 6px 12px rgb(0 0 0 / 0.35);
  }
  @media (orientation: landscape) {
    /* Beside the board, not on it. */
    .note {
      right: 20px;
      bottom: auto;
      left: auto;
      top: 50%;
      width: 280px;
      max-height: calc(100dvh - 20px);
      overflow: auto;
      translate: 0 -50%;
    }
  }
  .note :global(.ui-notice) {
    border: 0;
  }
  .menu li + li {
    border-top: 1px solid var(--rule);
  }
  .menu button {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 54px;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 600;
    font-size: 18px;
    text-align: left;
    cursor: pointer;
  }
  .menu button:hover {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
  @media (max-width: 760px) {
    .wait[data-status='out'] {
      padding: 20px;
    }
    .menu-button {
      top: 6px;
      left: 6px;
    }
  }
</style>
