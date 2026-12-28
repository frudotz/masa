<script lang="ts">
  import { NoticeBanner } from '@masa/ui/components';
  import type { HiddenInfoModel } from '../catalog/games';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    model: HiddenInfoModel;
    testId?: string | undefined;
  }

  let { model, testId = 'trust-notice' }: Props = $props();
  const locale = $derived($preferences.locale);
</script>

{#if model === 'trusted-dealer'}
  <NoticeBanner
    tone="warn"
    title={tLocale(locale, 'noticeCardHostTitle')}
    role="note"
    {testId}
  >
    {tLocale(locale, 'noticeCardHostBody')}
  </NoticeBanner>
{:else if model === 'per-player-commit'}
  <NoticeBanner
    tone="info"
    title={tLocale(locale, 'noticeFleetTitle')}
    role="note"
    {testId}
  >
    {tLocale(locale, 'noticeFleetBody')}
  </NoticeBanner>
{/if}
