<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Card } from '@masa/ui/components';
  import { tLocale } from '../lib/i18n';
  import { SOURCE_REPOSITORY_URL } from '../lib/legal';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
</script>

<div class="about-page" data-testid="screen-about">
  <header class="about-header">
    <h1>{t('aboutTitle')}</h1>
    <p class="muted">{t('aboutSubtitle')}</p>
  </header>

  <Card testId="about-attribution-card">
    <div class="about-stack">
      <p class="attribution-line" data-testid="about-copyright">
        {t('aboutCopyrightLine')}
      </p>
      <p class="attribution-sub" data-testid="about-attribution">
        {t('aboutAttributionLine')}
      </p>
    </div>
  </Card>

  <Card testId="about-licence-card">
    <div class="about-stack">
      <h2>{t('aboutLicenceHeading')}</h2>
      <p>{t('aboutLicenceBody')}</p>

      <h2>{t('aboutWarrantyHeading')}</h2>
      <p>{t('aboutWarrantyBody')}</p>

      <h2>{t('aboutSourceHeading')}</h2>
      <p>{t('aboutSourceBody')}</p>
      <p>
        <a
          href={SOURCE_REPOSITORY_URL}
          target="_blank"
          rel="noopener noreferrer"
          class="source-link mono"
          data-testid="about-source-link"
        >
          {SOURCE_REPOSITORY_URL}
        </a>
      </p>
    </div>
  </Card>

  <Card>
    <div class="about-stack">
      <h2>{t('aboutPrivacyHeading')}</h2>
      <p class="muted">{t('aboutPrivacyBody')}</p>
      <div>
        <Button variant="secondary" onclick={() => router.navigate('/')}>
          {t('actionBackToCatalogue')}
        </Button>
      </div>
    </div>
  </Card>
</div>

<style>
  .about-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 46rem;
    width: 100%;
    margin-inline: auto;
  }

  .about-header h1 {
    font-size: clamp(1.45rem, 2.8vw, 1.9rem);
  }

  .about-header p {
    margin-top: 0.25rem;
  }

  .about-stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .about-stack h2 {
    font-size: 1.05rem;
    margin-top: 0.25rem;
  }

  .attribution-line {
    font-size: 1.1rem;
    font-weight: 700;
  }

  .attribution-sub {
    font-size: 0.95rem;
    color: var(--text-secondary);
  }

  .source-link {
    display: inline-block;
    padding: 0.45rem 0.7rem;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-elevated);
    color: var(--text-primary);
    text-decoration: underline;
    overflow-wrap: anywhere;
  }
</style>
