<script lang="ts">
  import type { Locale, MessageKey } from '@masa/i18n';
  import type { Theme } from '@masa/ui';
  import {
    Button,
    Card,
    Dialog,
    NoticeBanner,
    SelectField,
    TextField,
    ToggleField,
  } from '@masa/ui/components';
  import { toastController } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);

  let resetDialogOpen = $state(false);

  const localeOptions = $derived([
    { value: 'tr', label: t('settingsLanguageTr') },
    { value: 'en', label: t('settingsLanguageEn') },
  ]);

  const themeOptions = $derived([
    { value: 'dark', label: t('settingsThemeDark') },
    { value: 'light', label: t('settingsThemeLight') },
  ]);

  function handleConfirmReset(): void {
    resetDialogOpen = false;
    preferences.reset();
    toastController.push(t('settingsResetSuccess'), 'ok');
  }
</script>

<div class="settings-page" data-testid="screen-settings">
  <header class="settings-header">
    <h1>{t('settingsTitle')}</h1>
    <p class="muted">{t('settingsSubtitle')}</p>
  </header>

  <Card>
    <div class="settings-stack">
      <h2>{t('settingsProfileTitle')}</h2>
      <TextField
        id="settings-nickname"
        label={t('settingsNicknameLabel')}
        hint={t('settingsNicknameHint')}
        value={$preferences.nickname}
        maxlength={24}
        testId="settings-nickname-input"
        oninput={(val) => preferences.setNickname(val)}
      />
    </div>
  </Card>

  <Card>
    <div class="settings-stack">
      <h2>{t('settingsAppearanceTitle')}</h2>
      <div class="two-col">
        <SelectField
          id="settings-locale"
          label={t('settingsLanguageLabel')}
          value={$preferences.locale}
          options={localeOptions}
          testId="settings-locale-select"
          onchange={(val) => preferences.setLocale(val as Locale)}
        />
        <SelectField
          id="settings-theme"
          label={t('settingsThemeLabel')}
          value={$preferences.theme}
          options={themeOptions}
          testId="settings-theme-select"
          onchange={(val) => preferences.setTheme(val as Theme)}
        />
      </div>

      <ToggleField
        id="settings-reduced-motion"
        label={t('settingsReducedMotionLabel')}
        hint={t('settingsReducedMotionHint')}
        checked={$preferences.reducedMotion}
        testId="settings-reduced-motion-toggle"
        onchange={(val) => preferences.setReducedMotion(val)}
      />

      <ToggleField
        id="settings-sound"
        label={t('settingsSoundLabel')}
        hint={t('settingsSoundHint')}
        checked={$preferences.soundEnabled}
        testId="settings-sound-toggle"
        onchange={(val) => preferences.setSoundEnabled(val)}
      />
    </div>
  </Card>

  <Card>
    <div class="settings-stack">
      <h2>{t('settingsConnectivityTitle')}</h2>
      <ToggleField
        id="settings-relay-fallback"
        label={t('settingsRelayPrefLabel')}
        hint={t('settingsRelayPrefHint')}
        checked={$preferences.allowRelayFallback}
        testId="settings-relay-toggle"
        onchange={(val) => preferences.setAllowRelayFallback(val)}
      />
    </div>
  </Card>

  <Card>
    <div class="settings-stack">
      <h2>{t('settingsStorageTitle')}</h2>
      <NoticeBanner
        tone={$preferences.storageBackend === 'indexeddb' ? 'ok' : 'warn'}
        testId="settings-storage-status"
      >
        {$preferences.storageBackend === 'indexeddb'
          ? t('settingsStorageIndexedDb')
          : t('settingsStorageFallback')}
      </NoticeBanner>

      <div class="settings-actions">
        <Button
          variant="danger"
          testId="settings-reset-btn"
          onclick={() => {
            resetDialogOpen = true;
          }}
        >
          {t('settingsResetButton')}
        </Button>
        <Button
          variant="secondary"
          href={router.href('/about')}
          testId="settings-about-link"
          onclick={(event) => {
            event.preventDefault();
            router.navigate('/about');
          }}
        >
          {t('settingsAboutLink')}
        </Button>
      </div>
    </div>
  </Card>
</div>

<Dialog
  open={resetDialogOpen}
  title={t('settingsResetDialogTitle')}
  description={t('settingsResetDialogBody')}
  closeLabel={t('actionClose')}
  testId="settings-reset-dialog"
  onclose={() => {
    resetDialogOpen = false;
  }}
>
  <p class="muted">
    {t('settingsStorageTitle')}: {$preferences.storageBackend}
  </p>
  {#snippet actions()}
    <Button
      variant="secondary"
      testId="reset-dialog-cancel"
      onclick={() => {
        resetDialogOpen = false;
      }}
    >
      {t('actionCancel')}
    </Button>
    <Button
      variant="danger"
      testId="reset-dialog-confirm"
      onclick={handleConfirmReset}
    >
      {t('actionConfirm')}
    </Button>
  {/snippet}
</Dialog>

<style>
  .settings-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    max-width: 46rem;
    width: 100%;
    margin-inline: auto;
  }

  .settings-header h1 {
    font-size: clamp(1.45rem, 2.8vw, 1.9rem);
  }

  .settings-header p {
    margin-top: 0.25rem;
  }

  .settings-stack {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .settings-stack h2 {
    font-size: 1.05rem;
  }

  .two-col {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
    gap: var(--space-3);
  }

  .settings-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
</style>
