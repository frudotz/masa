<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Notice } from '@masa/ui/components';
  import type { ConnectionSnapshot } from '../lib/connection/types';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    snapshot: ConnectionSnapshot;
    onretry: () => void;
    onmanual?: (() => void) | undefined;
    onend?: (() => void) | undefined;
  }

  let {
    snapshot,
    onretry,
    onmanual = undefined,
    onend = undefined,
  }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
</script>

<!-- Only what a player has to know. A good connection says nothing here. -->
{#if snapshot.mode === 'relay'}
  <Notice title={t('connRelayLabel')} testId="connection-note">
    <p>{t('connRelayDetail')}</p>
  </Notice>
{:else if snapshot.mode === 'reconnecting'}
  <Notice title={t('connReconnectingLabel')} testId="connection-note">
    <p>{t('connReconnectingDetail')}</p>
    {#snippet actions()}
      <Button onclick={onretry}>{t('actionRetry')}</Button>
    {/snippet}
  </Notice>
{:else if snapshot.mode === 'paused'}
  <Notice
    title={snapshot.waitingForSeatName
      ? t('connPausedLabel', { player: snapshot.waitingForSeatName })
      : t('connPausedSomeone')}
    testId="connection-note"
  >
    <p>{t('connPausedDetail')}</p>
    {#snippet actions()}
      <Button onclick={onretry}>{t('actionRetry')}</Button>
      {#if onend}
        <Button variant="quiet" testId="end-match" onclick={onend}>
          {t('connEndMatch')}
        </Button>
      {/if}
    {/snippet}
  </Notice>
{:else if snapshot.mode === 'quota-exhausted'}
  <Notice title={t('connQuotaLabel')} testId="connection-note">
    <p>
      {t('connQuotaDetail', {
        time: snapshot.quota?.resetUtcLabel ?? '00:00 UTC',
      })}
    </p>
  </Notice>
{:else if snapshot.mode === 'relay-disabled'}
  <Notice title={t('connRelayDisabledLabel')} testId="connection-note">
    <p>{t('connRelayDisabledDetail')}</p>
    {#snippet actions()}
      <Button onclick={onretry}>{t('actionRetry')}</Button>
      {#if onmanual}
        <Button variant="quiet" testId="use-manual" onclick={onmanual}>
          {t('connUseManual')}
        </Button>
      {/if}
    {/snippet}
  </Notice>
{/if}
