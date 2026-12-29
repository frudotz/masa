<script lang="ts">
  import type { OkeyView } from '@masa/game-okey';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import type { FinalProps } from '../types';

  let { view, names }: FinalProps<OkeyView> = $props();

  const rows = $derived(
    names
      .map((name, seat) => ({
        name,
        seat,
        points: view.table.scores[seat]!,
        won: view.table.end?.winners.includes(seat) ?? false,
      }))
      .sort((a, b) => Number(b.won) - Number(a.won) || b.points - a.points),
  );
</script>

<ol data-testid="okey-standings">
  {#each rows as { name, seat, points } (seat)}
    <li>
      <span class="name">{name}</span>
      <span>
        {tLocale($preferences.locale, 'okeyPoints', { count: points })}
      </span>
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
    overflow: hidden;
    font-size: 21px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
