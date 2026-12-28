<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import Page from '../components/Page.svelte';
  import { tLocale } from '../lib/i18n';
  import { SOURCE_REPOSITORY_URL } from '../lib/legal';
  import { preferences } from '../lib/preferences/preferences';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
</script>

<Page title={t('aboutTitle')} testId="screen-about">
  <div class="text">
    <p class="owner" data-testid="about-copyright">{t('aboutCopyrightLine')}</p>
    <p class="owner" lang="en" data-testid="about-attribution">
      {t('aboutAttributionLine')}
    </p>
    <p data-testid="about-licence">{t('aboutLicenceBody')}</p>
    <p data-testid="about-warranty">{t('aboutWarrantyBody')}</p>
    <h2>{t('aboutSourceHeading')}</h2>
    <p>
      <a
        href={SOURCE_REPOSITORY_URL}
        rel="noopener noreferrer"
        data-testid="about-source"
      >
        {SOURCE_REPOSITORY_URL}
      </a>
    </p>
    <h2>{t('aboutFontsHeading')}</h2>
    <p>{t('aboutFontsBody')}</p>
    <h2>{t('aboutPrivacyHeading')}</h2>
    <p>{t('aboutPrivacyBody')}</p>
  </div>
</Page>

<style>
  .text {
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 62ch;
  }
  .owner {
    font-weight: 700;
    font-size: 19px;
  }
  .owner + .owner {
    margin-top: -10px;
  }
  h2 {
    margin-top: 10px;
    font-size: 24px;
  }
  a {
    overflow-wrap: anywhere;
    font-weight: 700;
  }
</style>
