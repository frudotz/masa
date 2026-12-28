<script lang="ts">
  import { untrack } from 'svelte';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog, Notice, ToggleField } from '@masa/ui/components';
  import { GAME_CATALOG, getGameById } from '../catalog/games';
  import ConnectionNote from '../components/ConnectionNote.svelte';
  import RulesDialog from '../components/RulesDialog.svelte';
  import type { MatchFrame } from '../games/feed';
  import { finishSession, session } from '../games/session';
  import type { ActResult, GameUi } from '../games/types';
  import { leaveTable, startBotMatch } from '../lib/connection/play';
  import { roomExtras } from '../lib/connection/room-extras';
  import { connection, toastController } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';
  import { playSound } from '../lib/sound';

  interface Props {
    gameId: string;
  }

  let { gameId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const game = $derived(getGameById(gameId) ?? GAME_CATALOG[0]!);
  const match = $derived($session?.gameId === gameId ? $session : null);
  const snapshot = $derived($connection);
  const stopped = $derived(
    snapshot.mode === 'paused' || snapshot.mode === 'reconnecting',
  );

  let ui = $state.raw<GameUi | null>(null);
  let failed = $state(false);
  let frame = $state.raw<MatchFrame | null>(null);
  let dialog = $state<'menu' | 'rules' | 'resign' | 'leave' | null>(null);
  let shownRevision = 0;
  let ending = false;

  // Someone opened the address of a table directly: start against bots.
  $effect(() => {
    if ($session?.gameId !== gameId) untrack(() => void startBotMatch(gameId));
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
    const { feed } = match;
    return untrack(() =>
      feed.subscribe((next) => {
        frame = next;
        finishWhenShown();
      }),
    );
  });

  function onshown(revision: number): void {
    shownRevision = revision;
    match?.feed.shown(revision);
    finishWhenShown();
  }

  /** The last move stays on the board for a moment before the score paper comes. */
  function finishWhenShown(): void {
    const outcome = frame && ui?.outcome(frame.view);
    if (!match || !frame || !outcome || ending) return;
    if (shownRevision < (frame.events.at(-1)?.revision ?? 0)) return;
    ending = true;
    playSound('end', 0.5);
    const { names, shared } = match;
    const { view, seat } = frame;
    setTimeout(
      () => {
        if ($session !== match) return;
        const winner = outcome.winners[0];
        const alone = !outcome.draw && outcome.winners.length === 1;
        connection.adapter.finishMatch(
          alone ? (snapshot.seats[winner!]?.id ?? null) : null,
          {},
        );
        if (!outcome.draw) roomExtras.countMatch(names, outcome.winners);
        finishSession({ gameId, names, shared, seat, view, outcome });
        router.navigate('/result');
      },
      $preferences.reducedMotion ? 60 : 1500,
    );
  }

  async function act(intent: unknown): Promise<ActResult> {
    if (!match) return { ok: false, code: 'match-ended' };
    const answer = await match.feed.act(intent);
    if (!answer.ok) toastController.push(t('tableActionRefused'), 'warn');
    return answer;
  }

  async function resign(): Promise<void> {
    dialog = null;
    await act({ type: 'resign' });
  }

  async function offerDraw(): Promise<void> {
    dialog = null;
    if ((await act({ type: 'offer-draw' })).ok)
      toastController.push(t('tableDrawOffered'), 'info');
  }

  function endMatch(): void {
    connection.adapter.finishMatch(null, {}, true);
    if (match && frame)
      finishSession({
        gameId,
        names: match.names,
        shared: match.shared,
        seat: frame.seat,
        view: frame.view,
        outcome: { winners: [], draw: false, reason: 'endEarly' },
      });
    router.navigate('/result');
  }
</script>

<svelte:head><title>{t(game.nameKey)} · masa</title></svelte:head>

<div class="screen" data-testid="screen-table">
  <h1 class="sr-only">{t(game.nameKey)}</h1>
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

  {#if failed}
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
      <Table
        view={frame.view}
        seat={frame.seat}
        names={match.names}
        events={frame.events}
        busy={frame.busy || stopped}
        shared={match.shared}
        {act}
        {onshown}
      />
    {/key}
  {:else}
    <p class="wait" role="status">{t('tableLoading')}</p>
  {/if}

  {#if $roomExtras.stalledSeatName}
    <div class="note" data-testid="table-stalled">
      <Notice
        title={t('connStalledLabel', { player: $roomExtras.stalledSeatName })}
      >
        <p>{t('connStalledDetail')}</p>
        {#snippet actions()}
          <Button onclick={() => roomExtras.set({ stalledSeatName: null })}>
            {t('actionRetry')}
          </Button>
          <Button onclick={endMatch}>{t('connStalledRemove')}</Button>
          <Button variant="quiet" onclick={() => (dialog = 'leave')}>
            {t('tableLeave')}
          </Button>
        {/snippet}
      </Notice>
    </div>
  {:else if !['direct', 'local', 'manual'].includes(snapshot.mode)}
    <div class="note" data-testid="table-note" data-status={snapshot.mode}>
      <ConnectionNote
        {snapshot}
        onretry={() => connection.adapter.retryConnection()}
        onend={endMatch}
      />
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

<RulesDialog {game} open={dialog === 'rules'} onclose={() => (dialog = null)} />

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
      onclick={dialog === 'leave' ? leaveTable : resign}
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
    .menu-button {
      top: 6px;
      left: 6px;
    }
  }
</style>
