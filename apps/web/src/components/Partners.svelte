<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import type { TableSeat } from './RoomTable.svelte';

  interface Props {
    gameId: string;
    rules: Options;
    /** In the order of the chairs of the match. */
    seats: readonly TableSeat[];
  }

  /* Who sits opposite whom, said before the match where that makes them partners. */
  let { gameId, rules, seats }: Props = $props();

  const t = (
    key: MessageKey,
    params: Readonly<Record<string, string>>,
  ): string => tLocale($preferences.locale, key, params);
  const names = $derived(seats.map(({ name }) => name));
</script>

{#if gameId === 'okey-101' && rules['form'] === 'pairs' && names.length === 4}
  <p data-testid="partners">
    {t('okey101Seats', {
      a: names[0]!,
      b: names[2]!,
      c: names[1]!,
      d: names[3]!,
    })}
  </p>
{/if}

<style>
  p {
    overflow-wrap: anywhere;
    font-weight: 600;
  }
</style>
