<script lang="ts">
  import { preferences, type Theme } from '../lib/preferences.svelte.ts';
  import { swClient } from '../lib/sw-client.svelte.ts';
  import { t, type Locale } from '../lib/i18n.ts';

  function handleLocaleChange(event: Event): void {
    const target = event.currentTarget as HTMLSelectElement;
    preferences.setLocale(target.value === 'tr' ? 'tr' : 'en');
  }

  function handleThemeChange(event: Event): void {
    const target = event.currentTarget as HTMLSelectElement;
    const val = target.value;
    const next: Theme = val === 'light' || val === 'amoled' ? val : 'dark';
    preferences.setTheme(next);
  }

  function swStatusLabel(): string {
    const loc = preferences.locale;
    switch (swClient.status) {
      case 'active':
        return t(loc, 'settingsSwActive');
      case 'registering':
        return t(loc, 'settingsSwRegistering');
      case 'update-available':
        return t(loc, 'settingsSwUpdate');
      default:
        return t(loc, 'settingsSwUnsupported');
    }
  }
</script>

<section class="settings" aria-labelledby="settings-heading">
  <h1 id="settings-heading">{t(preferences.locale, 'settingsTitle')}</h1>

  <div class="panel settings-group">
    <div class="setting-row">
      <label for="setting-locale">{t(preferences.locale, 'settingsLanguage')}</label>
      <select
        id="setting-locale"
        class="select control-sm"
        value={preferences.locale}
        onchange={handleLocaleChange}
        data-testid="locale-select"
      >
        <option value={'en' satisfies Locale}>English</option>
        <option value={'tr' satisfies Locale}>Türkçe</option>
      </select>
    </div>

    <div class="setting-row">
      <label for="setting-theme">{t(preferences.locale, 'settingsTheme')}</label>
      <select
        id="setting-theme"
        class="select control-sm"
        value={preferences.theme}
        onchange={handleThemeChange}
        data-testid="theme-select"
      >
        <option value="dark">{t(preferences.locale, 'themeDark')}</option>
        <option value="light">{t(preferences.locale, 'themeLight')}</option>
        <option value="amoled">{t(preferences.locale, 'themeAmoled')}</option>
      </select>
    </div>

    <label class="toggle-row" for="setting-motion">
      <span>
        <strong>{t(preferences.locale, 'settingsMotion')}</strong>
        <span class="muted desc">{t(preferences.locale, 'settingsMotionDesc')}</span>
      </span>
      <input
        id="setting-motion"
        type="checkbox"
        class="checkbox"
        checked={preferences.reducedMotion}
        onchange={(e) => preferences.setReducedMotion((e.currentTarget as HTMLInputElement).checked)}
        data-testid="reduced-motion-toggle"
      />
    </label>

    <label class="toggle-row" for="setting-sound">
      <span>
        <strong>{t(preferences.locale, 'settingsSound')}</strong>
        <span class="muted desc">{t(preferences.locale, 'settingsSoundDesc')}</span>
      </span>
      <input
        id="setting-sound"
        type="checkbox"
        class="checkbox"
        checked={preferences.soundEnabled}
        onchange={(e) => preferences.setSoundEnabled((e.currentTarget as HTMLInputElement).checked)}
      />
    </label>

    <label class="toggle-row" for="setting-relay">
      <span>
        <strong>{t(preferences.locale, 'settingsRelay')}</strong>
        <span class="muted desc">{t(preferences.locale, 'settingsRelayDesc')}</span>
      </span>
      <input
        id="setting-relay"
        type="checkbox"
        class="checkbox"
        checked={preferences.relayOnly}
        onchange={(e) => preferences.setRelayOnly((e.currentTarget as HTMLInputElement).checked)}
      />
    </label>
  </div>

  <div class="panel settings-group">
    <h2 class="section-heading">{t(preferences.locale, 'settingsSwTitle')}</h2>
    <div class="setting-row">
      <span class="muted">{t(preferences.locale, 'settingsSwStatus')}</span>
      <span data-testid="sw-status-text">{swStatusLabel()}</span>
    </div>
    <div class="sw-actions">
      <button type="button" class="btn" onclick={() => void swClient.checkForUpdate()}>
        {t(preferences.locale, 'settingsCheckUpdate')}
      </button>
      {#if swClient.updateAvailable}
        <button type="button" class="btn btn-primary" onclick={() => swClient.applyUpdate()}>
          {t(preferences.locale, 'updateAction')}
        </button>
      {/if}
      <button type="button" class="btn btn-ghost" onclick={() => preferences.reset()}>
        {t(preferences.locale, 'settingsClearPrefs')}
      </button>
    </div>
  </div>
</section>

<style>
  .settings {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    max-width: 640px;
  }

  .settings h1 {
    font-size: 1.375rem;
    font-weight: 600;
  }

  .settings-group {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  .section-heading {
    font-size: 1rem;
    font-weight: 600;
  }

  .setting-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
  }

  .control-sm {
    width: auto;
    min-width: 180px;
    max-width: 100%;
  }

  .toggle-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    min-height: 44px;
    cursor: pointer;
    padding-top: 0.5rem;
    border-top: 1px solid var(--border-subtle);
  }

  .toggle-row strong {
    display: block;
    font-weight: 500;
  }

  .desc {
    display: block;
    font-size: 0.8125rem;
  }

  .checkbox {
    width: 22px;
    height: 22px;
    flex-shrink: 0;
    accent-color: var(--accent-primary);
  }

  .sw-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
</style>
