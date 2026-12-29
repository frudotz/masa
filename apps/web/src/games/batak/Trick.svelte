<script lang="ts">
  import { cards, type Table } from '@masa/game-batak';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import PackCard from '../../art/PackCard.svelte';
  import { cardName } from './hand';
  let {
    plays,
    names,
    me,
    fresh = null,
  }: {
    plays: Table['trick'];
    names: readonly string[];
    me: number;
    fresh?: number | null;
  } = $props();
  const t: Parameters<typeof cardName>[0] = (key, params) =>
    tLocale($preferences.locale, key, params);
  const places = [
    [0, 57, -5],
    [94, 0, 8],
    [0, -57, 5],
    [-94, 0, -9],
  ] as const;
</script>

<ol aria-label={t('batakTable')} data-testid="batak-trick">
  {#each plays as { seat, card } (card)}
    {const [x, y, angle] = $derived(places[(seat - me + 4) % 4]!)}
    <li
      class={{ fresh: fresh === card }}
      style:translate="{x}% {y}%"
      style:rotate="{angle}deg"
      style:--from="{x * 2}% {y * 2}%"
      data-played={card}
    >
      <PackCard
        face={cards[card]!}
        label={names[seat] + ', ' + cardName(t, card)}
      />
    </li>
  {/each}
</ol>

<style>
  ol {
    position: relative;
    width: 100%;
    aspect-ratio: 1/1.4;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    position: absolute;
    inset: 0;
    filter: drop-shadow(0 2px 2px #061d1d77);
  }
  .fresh {
    animation: land var(--motion-duration) ease-out;
  }
  @keyframes land {
    from {
      translate: var(--from);
      rotate: 0deg;
    }
  }
</style>
