<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import type { Component } from 'svelte';
  import {
    Button,
    Card,
    Dialog,
    NoticeBanner,
    PlayerSeat,
    SelectField,
    StatusIndicator,
  } from '@masa/ui/components';
  import {
    GAME_CATALOG,
    getGameById,
    type GameSlotProps,
  } from '../catalog/games';
  import QuotaGuidance from '../components/QuotaGuidance.svelte';
  import { getConnectionLabel } from '../lib/connection/presentation';
  import { connection } from '../lib/connection/store';
  import {
    CONNECTION_MODES,
    type ConnectionMode,
  } from '../lib/connection/types';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  interface Props {
    gameId: string;
  }

  let { gameId }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  let SlotComponent = $state<Component<GameSlotProps> | null>(null);
  let loadError = $state(false);
  let leaveDialogOpen = $state(false);

  const manifest = $derived(getGameById(gameId) ?? GAME_CATALOG[0]!);
  const snapshot = $derived($connection);

  // If user navigated straight to /table/:gameId without an active match, start a local match.
  $effect(() => {
    if (snapshot.seats.length === 0) {
      connection.adapter.startLocalMatch({
        gameId: manifest.gameId,
        playerName: preferences.getSnapshot().nickname,
      });
    }
  });

  // Lazily load the game slot module via dynamic import().
  $effect(() => {
    let cancelled = false;
    SlotComponent = null;
    loadError = false;
    void manifest
      .loadSlot()
      .then((mod) => {
        if (!cancelled) {
          SlotComponent = mod.default;
        }
      })
      .catch(() => {
        if (!cancelled) {
          loadError = true;
        }
      });
    return () => {
      cancelled = true;
    };
  });

  const connectionModeOptions = $derived(
    CONNECTION_MODES.map((mode) => ({
      value: mode,
      label: getConnectionLabel($preferences.locale, mode),
    })),
  );

  function handleSlotFinish(
    winnerSeatId: string | null,
    scores: Readonly<Record<string, number>>,
  ): void {
    connection.adapter.finishMatch(winnerSeatId, scores, false);
    router.navigate('/result');
  }

  function handleEndEarly(): void {
    connection.adapter.finishMatch(null, {}, true);
    router.navigate('/result');
  }

  function handleConfirmLeave(): void {
    leaveDialogOpen = false;
    connection.adapter.leaveRoom();
    router.navigate('/');
  }
</script>

<div class="table-page" data-testid="screen-table">
  <header class="table-topbar">
    <div class="table-title-group">
      <h1>{t(manifest.nameKey)}</h1>
      <StatusIndicator
        status={snapshot.mode}
        label={getConnectionLabel($preferences.locale, snapshot.mode)}
        demoTag={snapshot.isDemo ? t('demoBadge') : undefined}
        testId="table-connection-status"
      />
    </div>
    <div class="table-actions">
      <Button
        size="sm"
        variant="ghost"
        testId="table-settings-btn"
        onclick={() => router.navigate('/settings')}
      >
        {t('tableOpenSettings')}
      </Button>
      <Button
        size="sm"
        variant="danger"
        testId="table-leave-btn"
        onclick={() => {
          leaveDialogOpen = true;
        }}
      >
        {t('tableLeaveMatch')}
      </Button>
    </div>
  </header>

  {#if snapshot.mode === 'reconnecting'}
    <NoticeBanner
      tone="warn"
      title={t('connReconnectingLabel')}
      testId="table-reconnecting-banner"
    >
      {t('connReconnectingDetail')}
    </NoticeBanner>
  {:else if snapshot.mode === 'paused'}
    <Card elevated testId="table-paused-card">
      <div class="paused-stack">
        <h2>{t('tablePausedTitle')}</h2>
        <p class="muted">
          {t('tablePausedBody', {
            player: snapshot.waitingForSeatName ?? 'Deniz (Demo)',
          })}
        </p>
        <div class="paused-actions">
          <Button
            size="sm"
            variant="secondary"
            onclick={() => connection.adapter.retryConnection()}
          >
            {t('actionRetry')}
          </Button>
          <Button size="sm" variant="danger" onclick={handleEndEarly}>
            {t('tableEndMatchNow')}
          </Button>
        </div>
      </div>
    </Card>
  {:else if snapshot.mode === 'quota-exhausted'}
    <QuotaGuidance testId="table-quota-guidance" />
  {:else if snapshot.mode === 'relay-disabled'}
    <NoticeBanner
      tone="warn"
      title={t('connRelayDisabledLabel')}
      testId="table-relay-disabled-banner"
    >
      {t('relayDisabledActionsHint')}
    </NoticeBanner>
  {/if}

  <div class="table-layout">
    <div class="table-slot-area">
      {#if loadError}
        <Card testId="table-slot-error">
          <p>{t('tableSlotError')}</p>
        </Card>
      {:else if SlotComponent}
        <SlotComponent
          gameId={manifest.gameId}
          gameTitle={t(manifest.nameKey)}
          seats={snapshot.seats}
          disabled={snapshot.mode === 'paused'}
          onFinish={handleSlotFinish}
        />
      {:else}
        <Card testId="table-slot-loading">
          <p class="muted">{t('tableLoadingSlot')}</p>
        </Card>
      {/if}
    </div>

    <aside
      class="table-sidebar"
      aria-label={t('lobbySeatsTitle', {
        occupied: snapshot.seats.length,
        max: manifest.maxPlayers,
      })}
    >
      <Card compact>
        <div class="sidebar-stack">
          <h2 class="sidebar-heading">
            {t('lobbySeatsTitle', {
              occupied: snapshot.seats.length,
              max: manifest.maxPlayers,
            })}
          </h2>
          {#each snapshot.seats as seat, index (seat.id)}
            <PlayerSeat
              name={seat.name}
              shape={seat.shape}
              tone={seat.tone}
              isLocal={seat.isLocal}
              localTag={t('lobbyTagYou')}
              statusLabel={seat.connected
                ? t('lobbyTagReady')
                : t('lobbyTagDisconnected')}
              statusTone={seat.connected ? 'ok' : 'danger'}
              activeTurn={index === 0}
              compact
            />
          {/each}
        </div>
      </Card>

      {#if snapshot.isDemo}
        <Card compact elevated>
          <div class="sidebar-stack">
            <SelectField
              id="table-demo-connection-mode"
              label={t('demoSimLabel')}
              value={snapshot.mode}
              options={connectionModeOptions}
              testId="table-demo-mode-select"
              onchange={(val) =>
                connection.adapter.simulateMode?.(val as ConnectionMode)}
            />
          </div>
        </Card>
      {/if}
    </aside>
  </div>
</div>

<Dialog
  open={leaveDialogOpen}
  title={t('tableLeaveDialogTitle')}
  description={t('tableLeaveDialogBody')}
  closeLabel={t('actionClose')}
  testId="leave-table-dialog"
  onclose={() => {
    leaveDialogOpen = false;
  }}
>
  <p class="muted">{t('demoBannerBody')}</p>
  {#snippet actions()}
    <Button
      variant="secondary"
      testId="leave-dialog-cancel"
      onclick={() => {
        leaveDialogOpen = false;
      }}
    >
      {t('actionCancel')}
    </Button>
    <Button
      variant="danger"
      testId="leave-dialog-confirm"
      onclick={handleConfirmLeave}
    >
      {t('tableLeaveDialogConfirm')}
    </Button>
  {/snippet}
</Dialog>

<style>
  .table-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .table-topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .table-title-group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .table-title-group h1 {
    font-size: clamp(1.35rem, 2.5vw, 1.75rem);
  }

  .table-actions,
  .paused-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .table-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 17rem);
    gap: var(--space-4);
    align-items: start;
  }

  @media (max-width: 820px) {
    .table-layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .table-slot-area,
  .table-sidebar,
  .sidebar-stack,
  .paused-stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .sidebar-heading {
    font-size: 0.95rem;
  }
</style>
