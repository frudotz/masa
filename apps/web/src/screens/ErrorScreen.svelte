<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Card, StatusIndicator } from '@masa/ui/components';
  import QuotaGuidance from '../components/QuotaGuidance.svelte';
  import { connection } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router, type ErrorScreenKind } from '../lib/router/router';

  interface Props {
    kind: ErrorScreenKind;
  }

  let { kind }: Props = $props();
  const t = (key: MessageKey): string => tLocale($preferences.locale, key);

  const ERROR_COPY: Record<
    ErrorScreenKind,
    { titleKey: MessageKey; bodyKey: MessageKey }
  > = {
    'room-not-found': {
      titleKey: 'errorRoomNotFoundTitle',
      bodyKey: 'errorRoomNotFoundBody',
    },
    'room-full': {
      titleKey: 'errorRoomFullTitle',
      bodyKey: 'errorRoomFullBody',
    },
    'version-mismatch': {
      titleKey: 'errorVersionMismatchTitle',
      bodyKey: 'errorVersionMismatchBody',
    },
    'connection-failed': {
      titleKey: 'errorConnectionFailedTitle',
      bodyKey: 'errorConnectionFailedBody',
    },
    'host-lost': {
      titleKey: 'errorHostLostTitle',
      bodyKey: 'errorHostLostBody',
    },
    'quota-exhausted': {
      titleKey: 'errorQuotaExhaustedTitle',
      bodyKey: 'errorQuotaExhaustedBody',
    },
    offline: {
      titleKey: 'errorOfflineTitle',
      bodyKey: 'errorOfflineBody',
    },
    'not-found': {
      titleKey: 'errorNotFoundTitle',
      bodyKey: 'errorNotFoundBody',
    },
  };

  const ALL_ERROR_KINDS: readonly ErrorScreenKind[] = [
    'room-not-found',
    'room-full',
    'version-mismatch',
    'connection-failed',
    'host-lost',
    'quota-exhausted',
    'offline',
    'not-found',
  ];

  const copy = $derived(ERROR_COPY[kind]);

  async function handleManualFallback(): Promise<void> {
    const code = await connection.adapter.createRoom({
      gameId: 'checkers',
      playerName: $preferences.nickname,
    });
    connection.adapter.simulateMode?.('manual');
    router.navigate(`/room/${code}`);
  }

  function handleLocalFallback(): void {
    connection.adapter.startLocalMatch({
      gameId: 'checkers',
      playerName: $preferences.nickname,
    });
    router.navigate('/table/checkers');
  }
</script>

<div class="error-page" data-testid="screen-error" data-error-kind={kind}>
  <Card testId="error-main-card">
    <div class="error-stack">
      <StatusIndicator
        status={kind === 'quota-exhausted' ? 'quota-exhausted' : 'error'}
        label={t(copy.titleKey)}
        demoTag={$connection.isDemo ? t('demoBadge') : undefined}
      />

      <h1>{t(copy.titleKey)}</h1>
      <p class="muted">{t(copy.bodyKey)}</p>

      {#if kind === 'quota-exhausted'}
        <QuotaGuidance testId="error-quota-guidance" />
      {/if}

      <div class="error-actions">
        <Button
          variant="primary"
          testId="error-local-btn"
          onclick={handleLocalFallback}
        >
          {t('errorActionLocal')}
        </Button>
        {#if kind === 'connection-failed' || kind === 'quota-exhausted'}
          <Button
            variant="secondary"
            testId="error-manual-btn"
            onclick={handleManualFallback}
          >
            {t('errorActionManual')}
          </Button>
        {/if}
        <Button
          variant="ghost"
          testId="error-catalogue-btn"
          onclick={() => router.navigate('/')}
        >
          {t('actionBackToCatalogue')}
        </Button>
      </div>
    </div>
  </Card>

  <Card compact elevated>
    <div class="error-stack">
      <h2 class="sample-title">{t('errorSamplesTitle')}</h2>
      <div class="sample-links">
        {#each ALL_ERROR_KINDS as item (item)}
          <Button
            size="sm"
            variant={item === kind ? 'primary' : 'ghost'}
            onclick={() => router.navigate(`/error/${item}`)}
          >
            {t(ERROR_COPY[item].titleKey)}
          </Button>
        {/each}
      </div>
    </div>
  </Card>
</div>

<style>
  .error-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 46rem;
    width: 100%;
    margin-inline: auto;
  }

  .error-stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .error-stack h1 {
    font-size: clamp(1.35rem, 2.8vw, 1.8rem);
  }

  .error-actions,
  .sample-links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .sample-title {
    font-size: 0.95rem;
  }
</style>
