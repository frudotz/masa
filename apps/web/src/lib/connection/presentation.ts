import type { Locale, MessageKey } from '@masa/i18n';
import { tLocale } from '../i18n';
import type { ConnectionMode } from './types';

export function getConnectionLabel(
  locale: Locale,
  mode: ConnectionMode,
): string {
  const keyMap: Record<ConnectionMode, MessageKey> = {
    direct: 'connDirectLabel',
    relay: 'connRelayLabel',
    manual: 'connManualLabel',
    local: 'connLocalLabel',
    reconnecting: 'connReconnectingLabel',
    paused: 'connPausedLabel',
    'quota-exhausted': 'connQuotaLabel',
    'relay-disabled': 'connRelayDisabledLabel',
  };
  return tLocale(locale, keyMap[mode]);
}

export function getConnectionDetail(
  locale: Locale,
  mode: ConnectionMode,
  waitingForSeatName: string | null,
): string {
  if (mode === 'paused') {
    return tLocale(locale, 'connPausedDetail', {
      player: waitingForSeatName ?? 'Deniz (Demo)',
    });
  }
  const keyMap: Record<Exclude<ConnectionMode, 'paused'>, MessageKey> = {
    direct: 'connDirectDetail',
    relay: 'connRelayDetail',
    manual: 'connManualDetail',
    local: 'connLocalDetail',
    reconnecting: 'connReconnectingDetail',
    'quota-exhausted': 'connQuotaDetail',
    'relay-disabled': 'connRelayDisabledDetail',
  };
  return tLocale(locale, keyMap[mode]);
}
