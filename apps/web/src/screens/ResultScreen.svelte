<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Card, NoticeBanner, PlayerSeat } from '@masa/ui/components';
  import { GAME_CATALOG, getGameById } from '../catalog/games';
  import TrustNotice from '../components/TrustNotice.svelte';
  import { connection } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const snapshot = $derived($connection);
  const result = $derived(snapshot.lastResult);
  const game = $derived(
    getGameById(result?.gameId ?? snapshot.gameId) ?? GAME_CATALOG[0]!,
  );

  const displaySeats = $derived(
    snapshot.seats.length > 0
      ? snapshot.seats
      : [
          {
            id: 'seat-local',
            name: $preferences.nickname,
            role: 'host' as const,
            shape: 'circle' as const,
            tone: 'amber' as const,
            ready: true,
            connected: true,
            isLocal: true,
          },
          {
            id: 'seat-bot-preview',
            name: 'Masa Bot 1',
            role: 'bot' as const,
            shape: 'diamond' as const,
            tone: 'teal' as const,
            ready: true,
            connected: true,
            isLocal: false,
          },
        ],
  );

  const displayScores = $derived<Readonly<Record<string, number>>>(
    result?.scores && Object.keys(result.scores).length > 0
      ? result.scores
      : { 'seat-local': 30, 'seat-bot-preview': 10 },
  );

  const effectiveWinnerId = $derived(
    result ? result.winnerSeatId : 'seat-local',
  );

  const winnerName = $derived.by(() => {
    if (!effectiveWinnerId) return null;
    return displaySeats.find((s) => s.id === effectiveWinnerId)?.name ?? null;
  });

  const outcomeHeading = $derived.by(() => {
    if (result?.outcome === 'ended-early') {
      return t('resultEndedEarlyHeading');
    }
    if (winnerName) {
      return t('resultWinnerHeading', { player: winnerName });
    }
    return t('resultDrawHeading');
  });

  function handleRematch(): void {
    connection.adapter.rematch();
    router.navigate(`/table/${game.gameId}`);
  }

  function handleChangeGame(): void {
    connection.adapter.returnToLobby();
    const code = snapshot.roomCode ?? 'M4SA7K2P';
    router.navigate(`/room/${code}`);
  }

  function handleLeave(): void {
    connection.adapter.leaveRoom();
    router.navigate('/');
  }
</script>

<div class="result-page" data-testid="screen-result">
  <header class="result-header">
    <h1>{t('resultTitle')}</h1>
    <p class="outcome-line" data-testid="result-outcome">{outcomeHeading}</p>
  </header>

  {#if snapshot.isDemo}
    <NoticeBanner tone="demo" title={t('demoBadge')}>
      {t('resultDemoNote')}
    </NoticeBanner>
  {/if}

  <TrustNotice model={game.hiddenInformation} />

  <Card testId="result-standings-card">
    <div class="result-stack">
      <h2>{t('resultStandingsTitle')} · {t(game.nameKey)}</h2>
      <div class="standings-list">
        {#each displaySeats as seat (seat.id)}
          <PlayerSeat
            name={seat.name}
            shape={seat.shape}
            tone={seat.tone}
            isLocal={seat.isLocal}
            localTag={t('lobbyTagYou')}
            statusLabel={t('resultScoreLabel', {
              score: displayScores[seat.id] ?? 0,
            })}
            statusTone={seat.id === effectiveWinnerId ? 'ok' : 'neutral'}
          />
        {/each}
      </div>

      <div class="result-actions">
        <Button
          variant="primary"
          testId="result-rematch-btn"
          onclick={handleRematch}
        >
          {t('resultRematch')}
        </Button>
        <Button
          variant="secondary"
          testId="result-change-game-btn"
          onclick={handleChangeGame}
        >
          {t('resultChangeGame')}
        </Button>
        <Button variant="ghost" testId="result-leave-btn" onclick={handleLeave}>
          {t('resultLeaveRoom')}
        </Button>
      </div>
    </div>
  </Card>
</div>

<style>
  .result-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 46rem;
    width: 100%;
    margin-inline: auto;
  }

  .result-header h1 {
    font-size: clamp(1.45rem, 2.8vw, 1.9rem);
  }

  .outcome-line {
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--accent-primary);
    margin-top: 0.25rem;
  }

  .result-stack,
  .standings-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .result-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-top: var(--space-2);
  }
</style>
