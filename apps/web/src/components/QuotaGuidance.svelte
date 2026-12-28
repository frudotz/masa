<script lang="ts">
  import { NoticeBanner } from '@masa/ui/components';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    testId?: string | undefined;
  }

  let { testId = 'quota-guidance' }: Props = $props();
  const locale = $derived($preferences.locale);
</script>

<NoticeBanner
  tone="danger"
  title={tLocale(locale, 'quotaStillWorksTitle')}
  {testId}
>
  <ul class="quota-list">
    <li>{tLocale(locale, 'quotaStillWorksDirect')}</li>
    <li>{tLocale(locale, 'quotaStillWorksLocal')}</li>
    <li>{tLocale(locale, 'quotaStillWorksBots')}</li>
  </ul>
  <p class="quota-reset">{tLocale(locale, 'quotaResetNote')}</p>
</NoticeBanner>

<style>
  .quota-list {
    padding-left: 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    margin-bottom: 0.45rem;
  }

  .quota-reset {
    font-weight: 600;
  }
</style>
