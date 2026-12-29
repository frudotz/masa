<script lang="ts">
  import type { PistiView } from '@masa/game-pisti';
  import type { MessageKey } from '@masa/i18n';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import type { FinalProps } from '../types';

  let { view, names }: FinalProps<PistiView> = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  /** The winners first; two partners share a row. */
  const rows = $derived(
    [0, 1]
      .map((side) => ({
        side,
        name: new Intl.ListFormat($preferences.locale).format(
          names.filter((_, seat) => seat % 2 === side),
        ),
        points: view.table.scores[side]!,
        won: view.table.end?.winners.includes(side) ?? false,
      }))
      .sort((a, b) => Number(b.won) - Number(a.won) || b.points - a.points),
  );
</script>

<ol data-testid="pisti-standings">
  {#each rows as { side, name, points } (side)}
    <li>
      <span class="name">{name}</span>
      <span>{t('okeyPoints', { count: points })}</span>
    </li>
  {/each}
</ol>

<style>
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 12px;
    min-height: 38px;
    font-size: 19px;
  }
  .name {
    font-size: 21px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
</style>
