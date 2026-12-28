<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { SelectField } from '@masa/ui/components';
  import { roomExtras } from '../lib/connection/room-extras';
  import { connection } from '../lib/connection/store';
  import {
    CONNECTION_MODES,
    type ConnectionMode,
  } from '../lib/connection/types';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  /* Goes away by itself once snapshots stop saying `isDemo`. */
  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const labels: Readonly<Record<ConnectionMode, MessageKey>> = {
    direct: 'connDirectLabel',
    relay: 'connRelayLabel',
    manual: 'connManualLabel',
    local: 'connLocalLabel',
    reconnecting: 'connReconnectingLabel',
    paused: 'connPausedSomeone',
    'quota-exhausted': 'connQuotaLabel',
    'relay-disabled': 'connRelayDisabledLabel',
  };
  const guest = 'Nazlı';
  let extra = $state<string | null>(null);
  const options = $derived([
    ...CONNECTION_MODES.map((mode) => ({
      value: mode,
      label: t(labels[mode]),
    })),
    { value: 'knock', label: t('demoKnock') },
    { value: 'door-waiting', label: t('demoDoorWaiting') },
    { value: 'door-refused', label: t('demoDoorRefused') },
    { value: 'stalled', label: t('demoStalled') },
  ]);

  function choose(value: string): void {
    roomExtras.set({ knocks: [], door: 'none', stalledSeatName: null });
    extra = null;
    const mode = CONNECTION_MODES.find((item) => item === value);
    if (mode) {
      connection.adapter.simulateMode?.(mode);
      return;
    }
    extra = value;
    connection.adapter.simulateMode?.('direct');
    if (value === 'knock')
      roomExtras.set({ knocks: [{ id: 'trial-guest', name: guest }] });
    else if (value === 'door-waiting') roomExtras.set({ door: 'waiting' });
    else if (value === 'door-refused') roomExtras.set({ door: 'refused' });
    else
      roomExtras.set({
        stalledSeatName:
          $connection.seats.find((seat) => !seat.isLocal)?.name ?? guest,
      });
  }
</script>

{#if $connection.isDemo}
  <aside class="trial" data-testid="trial-controls">
    <p>{t('demoNote')}</p>
    <SelectField
      id="trial-state"
      label={t('demoStateLabel')}
      value={extra ?? $connection.mode}
      {options}
      testId="trial-state-select"
      onchange={choose}
    />
  </aside>
{/if}

<style>
  .trial {
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 16px;
  }
</style>
