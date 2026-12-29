<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Notice } from '@masa/ui/components';
  import type { Notice as Told, NoticeAction } from '../lib/connection/status';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    notice: Told;
    onaction: (action: NoticeAction) => void;
  }

  let { notice, onaction }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const labels: Readonly<Record<NoticeAction, MessageKey>> = {
    room: 'homeBackToRoom',
    retry: 'actionRetry',
    'take-back': 'connTakeBack',
    home: 'actionHome',
    leave: 'tableLeave',
    remove: 'connStalledRemove',
    continue: 'connContinueWithout',
    end: 'connEndMatch',
    reload: 'connReload',
  };
  const params = $derived(
    notice.params['player'] === ''
      ? { ...notice.params, player: t('unnamedPlayer') }
      : notice.params,
  );
</script>

<!-- Only what a player has to know. A good connection says nothing here. -->
<Notice title={t(notice.title, params)} testId="connection-note">
  {#if notice.body}<p>{t(notice.body, params)}</p>{/if}
  {#snippet actions()}
    {#each notice.actions as action (action)}
      <Button
        variant={action === 'leave' || action === 'end' ? 'quiet' : 'plain'}
        testId="note-{action}"
        onclick={() => onaction(action)}
      >
        {t(labels[action], params)}
      </Button>
    {/each}
  {/snippet}
</Notice>
