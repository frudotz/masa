<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { ToggleField } from '@masa/ui/components';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
</script>

<!-- Said before anybody connects: what a direct connection shows, and the way around it. -->
<div class="network" data-testid="network-choice">
  <p data-testid="address-note">{t('doorAddressNote')}</p>
  <ToggleField
    id="relay-only"
    label={t('netRelayOnly')}
    hint={t('netRelayHint')}
    checked={$preferences.relayOnly}
    testId="relay-only"
    onchange={(on) => preferences.setRelayOnly(on)}
  />
</div>

<style>
  .network {
    font-size: 16px;
  }
  .network :global(.ui-toggle-label) {
    font-size: 16px;
  }
  .network :global(.ui-toggle-hint) {
    font-size: 16px;
  }
</style>
