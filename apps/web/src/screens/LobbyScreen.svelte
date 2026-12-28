<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import {
    Button,
    Card,
    NoticeBanner,
    PlayerSeat,
    SelectField,
    StatusIndicator,
    TextField,
    ToggleField,
  } from '@masa/ui/components';
  import { GAME_CATALOG, getGameById } from '../catalog/games';
  import QuotaGuidance from '../components/QuotaGuidance.svelte';
  import TrustNotice from '../components/TrustNotice.svelte';
  import {
    getConnectionDetail,
    getConnectionLabel,
  } from '../lib/connection/presentation';
  import { connection, toastController } from '../lib/connection/store';
  import {
    CONNECTION_MODES,
    type ConnectionMode,
  } from '../lib/connection/types';
  import { copyToClipboard } from '../lib/dom';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  interface Props {
    roomCode: string;
    initialPreJoin: boolean;
    invitedGameId: string | null;
  }

  let { roomCode, initialPreJoin, invitedGameId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  let hasJoinedThisRoute = $state(false);
  let preJoinNickname = $state(preferences.getSnapshot().nickname);
  let trustAccepted = $state(false);
  let preJoinError = $state<string | undefined>(undefined);
  let manualAnswer = $state('');
  let manualError = $state<string | undefined>(undefined);

  const snapshot = $derived($connection);

  const activeGameId = $derived(
    invitedGameId && getGameById(invitedGameId)
      ? invitedGameId
      : snapshot.gameId,
  );
  const currentGame = $derived(getGameById(activeGameId) ?? GAME_CATALOG[0]!);

  const showPreJoin = $derived(
    initialPreJoin &&
      !hasJoinedThisRoute &&
      (snapshot.roomCode !== roomCode || snapshot.seats.length === 0),
  );

  // Ensure direct navigation to /room/:code (not pre-join) hydrates a demo lobby room.
  $effect(() => {
    if (!initialPreJoin && snapshot.roomCode !== roomCode) {
      void connection.adapter.createRoom({
        gameId: activeGameId,
        playerName: preferences.getSnapshot().nickname,
      });
    }
  });

  const localSeat = $derived(
    snapshot.seats.find((seat) => seat.isLocal) ?? null,
  );
  const readyCount = $derived(
    snapshot.seats.filter((seat) => seat.ready).length,
  );
  const openSeatCount = $derived(
    Math.max(0, currentGame.maxPlayers - snapshot.seats.length),
  );
  const openSeatIndexes = $derived(
    Array.from({ length: openSeatCount }, (_, i) => i),
  );
  const canStartMatch = $derived(
    readyCount >= currentGame.minPlayers &&
      snapshot.mode !== 'quota-exhausted' &&
      snapshot.mode !== 'paused',
  );

  const gameOptions = $derived(
    GAME_CATALOG.map((g) => ({
      value: g.gameId,
      label: t(g.nameKey),
    })),
  );

  const connectionModeOptions = $derived(
    CONNECTION_MODES.map((mode) => ({
      value: mode,
      label: getConnectionLabel($preferences.locale, mode),
    })),
  );

  async function handlePreJoinSubmit(event: {
    preventDefault(): void;
  }): Promise<void> {
    event.preventDefault();
    if (currentGame.hiddenInformation !== 'open' && !trustAccepted) {
      preJoinError = t('noticePreJoinRequired');
      return;
    }
    preJoinError = undefined;
    const name = preJoinNickname.trim() || $preferences.nickname;
    preferences.setNickname(name);

    const inviteSecret = router.consumeInviteSecret(roomCode);
    if (inviteSecret) {
      await connection.adapter.joinByInvite({
        roomId: roomCode,
        secret: inviteSecret,
        playerName: name,
        gameId: currentGame.gameId,
      });
    } else {
      await connection.adapter.joinByCode({
        code: roomCode,
        playerName: name,
        gameId: currentGame.gameId,
      });
    }
    hasJoinedThisRoute = true;
    router.navigate(`/room/${roomCode}`);
  }

  async function handleCopyCode(): Promise<void> {
    const ok = await copyToClipboard(snapshot.roomCode ?? roomCode);
    toastController.push(
      ok ? t('toastCodeCopied') : t('toastCopyFailed'),
      ok ? 'ok' : 'warn',
    );
  }

  async function handleCopyInvite(): Promise<void> {
    const creds = connection.adapter.getDemoInviteCredentials?.();
    if (!creds) return;
    const url = router.buildInviteUrl(creds.roomId, creds.secret, creds.gameId);
    const ok = await copyToClipboard(url);
    toastController.push(
      ok ? t('toastInviteCopied') : t('toastCopyFailed'),
      ok ? 'ok' : 'warn',
    );
  }

  function handleToggleReady(): void {
    const next = !(localSeat?.ready ?? false);
    connection.adapter.setReady(next);
    toastController.push(t('toastReadyUpdated'), 'info');
  }

  function handleAddBot(): void {
    connection.adapter.addBot();
    toastController.push(t('toastBotAdded'), 'info');
  }

  function handleStartMatch(): void {
    connection.adapter.startMatch();
    router.navigate(`/table/${snapshot.gameId}`);
  }

  function handleModeSimulation(value: string): void {
    const mode = value as ConnectionMode;
    connection.adapter.simulateMode?.(mode);
    toastController.push(
      t('toastModeChanged', {
        mode: getConnectionLabel($preferences.locale, mode),
      }),
      'demo',
    );
  }

  function handleApplyManualAnswer(event: { preventDefault(): void }): void {
    event.preventDefault();
    const ok = connection.adapter.acceptManualAnswer(manualAnswer);
    if (!ok) {
      manualError = t('catalogueQuickJoinError');
      return;
    }
    manualError = undefined;
  }

  function handleSwitchLocal(): void {
    connection.adapter.startLocalMatch({
      gameId: currentGame.gameId,
      playerName: $preferences.nickname,
    });
    router.navigate(`/table/${currentGame.gameId}`);
  }

  function roleLabel(role: 'host' | 'guest' | 'bot'): string {
    if (role === 'host') return t('lobbyRoleHost');
    if (role === 'bot') return t('lobbyRoleBot');
    return t('lobbyRoleGuest');
  }
</script>

<div class="lobby-page" data-testid="screen-lobby">
  {#if showPreJoin}
    <Card testId="pre-join-card">
      <form class="pre-join-form" onsubmit={handlePreJoinSubmit} novalidate>
        <div class="pre-join-head">
          <h1>{t('lobbyPreJoinTitle')}</h1>
          <p class="muted">{t('lobbyPreJoinSubtitle')}</p>
          <div class="pre-join-badges">
            <span class="code-chip mono">
              {t('lobbyPreJoinRoomBadge', { code: roomCode })}
            </span>
            {#if router.hasPendingInvite(roomCode) || $router.inviteFragmentCleared}
              <span class="invite-chip" data-testid="invite-cleared-badge">
                {t('lobbyPreJoinInviteBadge')}
              </span>
            {/if}
          </div>
        </div>

        {#if $router.inviteFragmentCleared}
          <NoticeBanner tone="ok" testId="invite-fragment-cleared-notice">
            {t('lobbyInviteClearedNotice')}
          </NoticeBanner>
        {/if}

        <TrustNotice
          model={currentGame.hiddenInformation}
          testId="pre-join-trust-notice"
        />

        <TextField
          id="pre-join-nickname"
          label={t('catalogueQuickJoinNameLabel')}
          bind:value={preJoinNickname}
          maxlength={24}
          testId="pre-join-nickname-input"
        />

        {#if currentGame.hiddenInformation !== 'open'}
          <ToggleField
            id="pre-join-trust-ack"
            label={t('noticePreJoinCheckbox')}
            bind:checked={trustAccepted}
            testId="pre-join-trust-checkbox"
          />
          {#if preJoinError}
            <p class="inline-error" role="alert">{preJoinError}</p>
          {/if}
        {/if}

        <div class="row-actions">
          <Button type="submit" variant="primary" testId="pre-join-submit-btn">
            {t('lobbyPreJoinSubmit')}
          </Button>
          <Button variant="ghost" onclick={() => router.navigate('/')}>
            {t('actionBackToCatalogue')}
          </Button>
        </div>
      </form>
    </Card>
  {:else}
    <header class="lobby-header">
      <div>
        <h1>{t('lobbyTitle')}</h1>
        <p class="muted">
          {t('lobbyCodeLabel')}:
          <strong class="mono" data-testid="lobby-room-code">
            {snapshot.roomCode ?? roomCode}
          </strong>
        </p>
      </div>
      <StatusIndicator
        status={snapshot.mode}
        label={getConnectionLabel($preferences.locale, snapshot.mode)}
        detail={getConnectionDetail(
          $preferences.locale,
          snapshot.mode,
          snapshot.waitingForSeatName,
        )}
        demoTag={snapshot.isDemo ? t('demoBadge') : undefined}
        testId="lobby-connection-status"
      />
    </header>

    {#if $router.inviteFragmentCleared}
      <NoticeBanner tone="ok" testId="invite-fragment-cleared-notice">
        {t('lobbyInviteClearedNotice')}
      </NoticeBanner>
    {/if}

    <TrustNotice
      model={currentGame.hiddenInformation}
      testId="lobby-trust-notice"
    />

    {#if snapshot.mode === 'quota-exhausted'}
      <QuotaGuidance testId="lobby-quota-guidance" />
    {/if}

    {#if snapshot.mode === 'relay-disabled'}
      <NoticeBanner
        tone="warn"
        title={t('connRelayDisabledLabel')}
        testId="lobby-relay-disabled-notice"
      >
        <p>{t('relayDisabledActionsHint')}</p>
        <div class="banner-actions">
          <Button
            size="sm"
            variant="secondary"
            onclick={() => connection.adapter.retryConnection()}
          >
            {t('actionRetry')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => connection.adapter.simulateMode?.('manual')}
          >
            {t('errorActionManual')}
          </Button>
          <Button size="sm" variant="primary" onclick={handleSwitchLocal}>
            {t('errorActionLocal')}
          </Button>
        </div>
      </NoticeBanner>
    {/if}

    {#if snapshot.mode === 'manual'}
      <Card testId="manual-exchange-card">
        <div class="section-stack">
          <h2>{t('manualTitle')}</h2>
          <NoticeBanner tone="warn" testId="manual-limit-warning">
            <p class="manual-strong">{t('manualLimitWarning')}</p>
            <p>{t('manualSecurityNote')}</p>
            <p>{t('manualConstraintsList')}</p>
          </NoticeBanner>

          <div class="row-actions">
            <Button
              variant="secondary"
              testId="manual-create-offer-btn"
              onclick={() => connection.adapter.createManualOffer()}
            >
              {t('manualCreateOffer')}
            </Button>
          </div>

          {#if snapshot.manual.offerCode}
            <TextField
              id="manual-offer-output"
              label={t('manualOfferLabel')}
              value={snapshot.manual.offerCode}
              readonly
              monospace
              testId="manual-offer-input"
            />
          {/if}

          <form class="manual-form" onsubmit={handleApplyManualAnswer}>
            <TextField
              id="manual-answer-input"
              label={t('manualAnswerLabel')}
              bind:value={manualAnswer}
              placeholder={t('manualAnswerPlaceholder')}
              error={manualError}
              monospace
              testId="manual-answer-input"
            />
            <div>
              <Button
                type="submit"
                variant="primary"
                testId="manual-apply-answer-btn"
              >
                {t('manualApplyAnswer')}
              </Button>
            </div>
          </form>

          {#if snapshot.manual.step === 'connected'}
            <NoticeBanner tone="ok" testId="manual-connected-notice">
              {t('manualConnectedNotice')}
            </NoticeBanner>
          {/if}
        </div>
      </Card>
    {/if}

    <div class="lobby-grid">
      <Card testId="lobby-seats-card">
        <div class="section-stack">
          <div class="section-row">
            <h2>
              {t('lobbySeatsTitle', {
                occupied: snapshot.seats.length,
                max: currentGame.maxPlayers,
              })}
            </h2>
            {#if openSeatCount > 0}
              <Button
                size="sm"
                variant="secondary"
                testId="lobby-add-bot-btn"
                onclick={handleAddBot}
              >
                {t('lobbyAddBot')}
              </Button>
            {/if}
          </div>

          <div class="seats-list">
            {#each snapshot.seats as seat (seat.id)}
              <PlayerSeat
                name={seat.name}
                roleLabel={roleLabel(seat.role)}
                statusLabel={!seat.connected
                  ? t('lobbyTagDisconnected')
                  : seat.ready
                    ? t('lobbyTagReady')
                    : t('lobbyTagNotReady')}
                statusTone={!seat.connected
                  ? 'danger'
                  : seat.ready
                    ? 'ok'
                    : 'warn'}
                shape={seat.shape}
                tone={seat.tone}
                isLocal={seat.isLocal}
                localTag={t('lobbyTagYou')}
                testId={`seat-${seat.id}`}
              >
                {#snippet action()}
                  {#if !seat.isLocal && seat.role === 'bot'}
                    <Button
                      size="sm"
                      variant="ghost"
                      onclick={() => connection.adapter.removeSeat(seat.id)}
                    >
                      {t('lobbyRemoveSeat')}
                    </Button>
                  {/if}
                {/snippet}
              </PlayerSeat>
            {/each}

            {#each openSeatIndexes as idx (idx)}
              <PlayerSeat
                name={t('lobbySeatEmpty')}
                statusLabel={t('lobbySeatWaiting')}
                empty
              />
            {/each}
          </div>

          <div class="row-actions">
            <Button
              variant={localSeat?.ready ? 'secondary' : 'primary'}
              ariaPressed={localSeat?.ready ?? false}
              testId="lobby-ready-btn"
              onclick={handleToggleReady}
            >
              {localSeat?.ready
                ? t('lobbyUnreadyToggle')
                : t('lobbyReadyToggle')}
            </Button>
            <Button
              variant="primary"
              disabled={!canStartMatch}
              testId="lobby-start-match-btn"
              onclick={handleStartMatch}
            >
              {t('lobbyStartMatch')}
            </Button>
          </div>

          {#if readyCount < currentGame.minPlayers}
            <p class="muted small-note">
              {t('lobbyStartNeedsReady', { min: currentGame.minPlayers })}
            </p>
          {/if}
        </div>
      </Card>

      <div class="side-column">
        <Card testId="lobby-config-card">
          <div class="section-stack">
            <h2>{t('lobbyInviteSectionTitle')}</h2>
            <p class="muted small-note">{t('lobbyInviteHint')}</p>

            <SelectField
              id="lobby-game-select"
              label={t('lobbyGameSelectLabel')}
              value={currentGame.gameId}
              options={gameOptions}
              testId="lobby-game-select"
              onchange={(val) => connection.adapter.setGame(val)}
            />

            <div class="row-actions">
              <Button
                size="sm"
                variant="secondary"
                testId="lobby-copy-code-btn"
                onclick={handleCopyCode}
              >
                {t('lobbyCopyCode')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                testId="lobby-copy-invite-btn"
                onclick={handleCopyInvite}
              >
                {t('lobbyCopyInvite')}
              </Button>
            </div>
          </div>
        </Card>

        {#if snapshot.isDemo}
          <Card elevated testId="demo-connection-sim">
            <div class="section-stack">
              <h2>{t('demoSimTitle')}</h2>
              <p class="muted small-note">{t('demoSimHelp')}</p>
              <SelectField
                id="demo-connection-mode"
                label={t('demoSimLabel')}
                value={snapshot.mode}
                options={connectionModeOptions}
                testId="demo-connection-mode-select"
                onchange={handleModeSimulation}
              />
              <div class="row-actions">
                <Button
                  size="sm"
                  variant="ghost"
                  testId="open-error-preview-btn"
                  onclick={() => router.navigate('/error/connection-failed')}
                >
                  {t('lobbyOpenErrorDemo')}
                </Button>
              </div>
            </div>
          </Card>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .lobby-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .lobby-header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .lobby-header h1,
  .pre-join-head h1 {
    font-size: clamp(1.4rem, 2.8vw, 1.85rem);
  }

  .lobby-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: var(--space-4);
    align-items: start;
  }

  @media (max-width: 780px) {
    .lobby-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .side-column,
  .section-stack,
  .pre-join-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .section-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .seats-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .row-actions,
  .banner-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-top: var(--space-1);
  }

  .small-note {
    font-size: 0.875rem;
  }

  .pre-join-badges {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }

  .code-chip,
  .invite-chip {
    font-size: 0.82rem;
    font-weight: 700;
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-elevated);
  }

  .invite-chip {
    border-color: var(--status-ok-border);
    background-color: var(--status-ok-bg);
    color: var(--status-ok-text);
  }

  .inline-error {
    color: var(--status-danger-text);
    background-color: var(--status-danger-bg);
    border: 1px solid var(--status-danger-border);
    border-radius: var(--radius-sm);
    padding: 0.45rem 0.7rem;
    font-size: 0.875rem;
    font-weight: 600;
  }

  .manual-strong {
    font-weight: 700;
    margin-bottom: 0.35rem;
  }

  .manual-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
</style>
