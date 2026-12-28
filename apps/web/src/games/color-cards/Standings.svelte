<script lang="ts">
  import type { CardView } from '@masa/game-color-cards';
  import CardFan from '../../art/CardFan.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import type { FinalProps } from '../types';

  let { view, names }: FinalProps<CardView> = $props();

  const rows = $derived(
    names
      .map((name, seat) => ({
        name,
        seat,
        count: view.table.sizes[seat]!,
        out: view.table.status[seat] !== 'playing',
        won: view.table.end?.winners.includes(seat) ?? false,
      }))
      .sort(
        (a, b) =>
          Number(b.won) - Number(a.won) ||
          Number(a.out) - Number(b.out) ||
          a.count - b.count,
      ),
  );
</script>

<ol>
  {#each rows as { name, seat, count, out } (seat)}
    <li>
      <span class="fan"><CardFan {count} /></span>
      <span class="name">{name}</span>
      <span>
        {out
          ? tLocale($preferences.locale, 'cardsOut')
          : tLocale($preferences.locale, 'cardsCount', { count })}
      </span>
    </li>
  {/each}
</ol>

<style>
  li {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr) auto;
    align-items: center;
    gap: 12px;
    min-height: 46px;
    font-size: 19px;
  }
  .name {
    overflow: hidden;
    font-size: 21px;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 760px) {
    li {
      min-height: 40px;
    }
  }
</style>
