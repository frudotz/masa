<script lang="ts">
  import type { Locale, MessageKey } from '@masa/i18n';
  import {
    Button,
    Dialog,
    SelectField,
    TextField,
    ToggleField,
  } from '@masa/ui/components';
  import Link from '../components/Link.svelte';
  import Page from '../components/Page.svelte';
  import { toastController } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);

  let resetting = $state(false);

  const locales = $derived([
    { value: 'tr', label: t('settingsLanguageTr') },
    { value: 'en', label: t('settingsLanguageEn') },
  ]);

  function reset(): void {
    resetting = false;
    preferences.reset();
    toastController.push(t('settingsResetDone'), 'ok');
  }
</script>

<Page title={t('settingsTitle')} testId="screen-settings">
  <div class="fields">
    <TextField
      id="settings-nickname"
      label={t('settingsNickname')}
      hint={t('settingsNicknameHint')}
      value={$preferences.nickname}
      maxlength={24}
      autocomplete="nickname"
      testId="settings-nickname"
      oninput={(value) => preferences.setNickname(value)}
    />
    <SelectField
      id="settings-locale"
      label={t('settingsLanguage')}
      value={$preferences.locale}
      options={locales}
      testId="settings-locale"
      onchange={(value) => preferences.setLocale(value as Locale)}
    />
  </div>
  <div class="switches">
    <ToggleField
      id="settings-chat"
      label={t('chatTitle')}
      checked={$preferences.chatEnabled}
      testId="settings-chat"
      onchange={(on) => preferences.setChatEnabled(on)}
    />
    <ToggleField
      id="settings-sound"
      label={t('tableSound')}
      hint={t('settingsSoundHint')}
      checked={$preferences.soundEnabled}
      testId="settings-sound"
      onchange={(on) => preferences.setSoundEnabled(on)}
    />
    <ToggleField
      id="settings-motion"
      label={t('tableReducedMotion')}
      hint={t('settingsReducedMotionHint')}
      checked={$preferences.reducedMotion}
      testId="settings-motion"
      onchange={(on) => preferences.setReducedMotion(on)}
    />
    <ToggleField
      id="settings-relay"
      label={t('settingsRelay')}
      hint={t('settingsRelayHint')}
      checked={$preferences.allowRelayFallback}
      testId="settings-relay"
      onchange={(on) => preferences.setAllowRelayFallback(on)}
    />
    <ToggleField
      id="settings-relay-only"
      label={t('netRelayOnly')}
      hint={t('netRelayHint')}
      checked={$preferences.relayOnly}
      testId="settings-relay-only"
      onchange={(on) => preferences.setRelayOnly(on)}
    />
  </div>
  <p data-testid="settings-storage">
    {$preferences.storageBackend === 'indexeddb'
      ? t('settingsStored')
      : t('settingsStoredMemory')}
  </p>
  <div class="row">
    <Button testId="settings-reset" onclick={() => (resetting = true)}>
      {t('settingsReset')}
    </Button>
    <Link to="/about" testId="settings-about">{t('aboutTitle')}</Link>
  </div>
</Page>

<Dialog
  open={resetting}
  title={t('settingsResetTitle')}
  closeLabel={t('actionClose')}
  testId="settings-reset-dialog"
  onclose={() => (resetting = false)}
>
  <p>{t('settingsResetBody')}</p>
  {#snippet actions()}
    <Button variant="main" testId="reset-confirm" onclick={reset}>
      {t('settingsReset')}
    </Button>
    <Button onclick={() => (resetting = false)}>{t('actionCancel')}</Button>
  {/snippet}
</Dialog>

<style>
  .fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px 24px;
  }
  .switches {
    margin: 22px 0;
  }
  .switches > :global(* + *) {
    border-top: 1px solid var(--rule);
  }
  .switches :global(.ui-toggle-row) {
    padding: 10px 0;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 24px;
    margin-top: 18px;
  }
  @media (max-width: 760px) {
    .fields {
      grid-template-columns: 1fr;
    }
  }
</style>
