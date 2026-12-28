<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import Link from '../components/Link.svelte';
  import { openRoom, startBotMatch } from '../lib/connection/play';
  import { connection } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router, type ErrorScreenKind } from '../lib/router/router';

  interface Props {
    kind: ErrorScreenKind;
  }

  let { kind }: Props = $props();
  const t = (key: MessageKey): string => tLocale($preferences.locale, key);

  type Way = 'home' | 'own-table' | 'here' | 'manual' | 'reload';
  const errors: Readonly<
    Record<
      ErrorScreenKind,
      { title: MessageKey; body: MessageKey; ways: readonly Way[] }
    >
  > = {
    'room-not-found': {
      title: 'errorRoomNotFoundTitle',
      body: 'errorRoomNotFoundBody',
      ways: ['home', 'own-table'],
    },
    'room-full': {
      title: 'errorRoomFullTitle',
      body: 'errorRoomFullBody',
      ways: ['own-table', 'home'],
    },
    'version-mismatch': {
      title: 'errorVersionMismatchTitle',
      body: 'errorVersionMismatchBody',
      ways: ['reload', 'home'],
    },
    'connection-failed': {
      title: 'errorConnectionFailedTitle',
      body: 'errorConnectionFailedBody',
      ways: ['reload', 'manual', 'here'],
    },
    'host-lost': {
      title: 'errorHostLostTitle',
      body: 'errorHostLostBody',
      ways: ['own-table', 'home'],
    },
    'quota-exhausted': {
      title: 'errorQuotaExhaustedTitle',
      body: 'errorQuotaExhaustedBody',
      ways: ['here', 'home'],
    },
    offline: {
      title: 'errorOfflineTitle',
      body: 'errorOfflineBody',
      ways: ['here', 'reload'],
    },
    'not-found': {
      title: 'errorNotFoundTitle',
      body: 'errorNotFoundBody',
      ways: ['home'],
    },
  };
  const { title, body, ways } = $derived(errors[kind]);
  const gameId = $derived($connection.gameId);

  const actions: Readonly<Record<Way, { label: MessageKey; go: () => void }>> =
    {
      home: { label: 'actionHome', go: () => router.navigate('/') },
      'own-table': { label: 'navOwnTable', go: () => void openRoom(gameId) },
      here: { label: 'errorPlayHere', go: () => void startBotMatch(gameId) },
      reload: { label: 'actionRetry', go: () => window.location.reload() },
      manual: {
        label: 'connUseManual',
        go: async () => {
          await openRoom(gameId);
          connection.adapter.createManualOffer();
        },
      },
    };
</script>

<svelte:head><title>{t(title)} · masa</title></svelte:head>

<!-- An empty table: somebody has cleared it. -->
<div class="error" data-testid="screen-error" data-error-kind={kind}>
  <Link to="/" class="logo" label="masa, {t('actionHome')}">masa</Link>
  <div class="text">
    <h1>{t(title)}</h1>
    <p>{t(body)}</p>
    <div class="ways">
      {#each ways as way, i (way)}
        <Button
          variant={i === 0 ? 'main' : 'plain'}
          testId="error-{way}"
          onclick={actions[way].go}
        >
          {t(actions[way].label)}
        </Button>
      {/each}
    </div>
  </div>
</div>

<style>
  .error {
    display: grid;
    grid-template-rows: auto 1fr;
    justify-items: start;
    min-height: 100dvh;
    padding: 18px 40px 40px;
  }
  .text {
    align-self: center;
    max-width: 620px;
    padding-bottom: 12vh;
  }
  h1 {
    font-size: 58px;
  }
  p {
    margin: 14px 0 24px;
    font-size: 21px;
  }
  .ways {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  @media (max-width: 760px) {
    .error {
      padding: 14px 18px 24px;
    }
    h1 {
      font-size: 42px;
    }
    p {
      font-size: 18px;
    }
  }
</style>
