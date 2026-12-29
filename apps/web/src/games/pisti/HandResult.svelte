<script lang="ts">
  import { pistiBonus, type PistiView } from '@masa/game-pisti';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { cardName, openHeap } from './names';
  import Opened from './Opened.svelte';

  interface Props {
    table: PistiView['table'];
    /** By side. */
    names: readonly [string, string];
    /** Own side first. */
    sides: readonly [number, number];
    busy: boolean;
    ondeal: () => void;
  }

  /* The hand is over: both heaps are turned over, counted and written down. */
  let { table, names, sides, busy, ondeal }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const result = $derived(table.result!);
  const bonus = $derived(
    table.pistiCards.map((cards) =>
      cards.reduce((sum, card) => sum + pistiBonus(card), 0),
    ),
  );
  const heaps = $derived(
    result.captured.map((cards, side) =>
      openHeap(cards, table.pistiCards[side]!),
    ),
  );
  const wide = $derived(Math.max(4, ...heaps.map((heap) => heap.wide)));
  const rows = $derived([
    { key: 'pistiPistis', of: (side: number) => bonus[side]! },
    { key: 'pistiCardPoints', of: (side: number) => result.cardPoints[side]! },
    {
      key: 'pistiMost',
      of: (side: number) => (result.majority === side ? 3 : 0),
    },
    { key: 'pistiThisHand', of: (side: number) => result.points[side]! },
    { key: 'pistiTotal', of: (side: number) => table.scores[side]! },
  ] as const);
  const spoken = (side: number) => {
    const pistis = table.pistiCards[side]!;
    return t(pistis.length ? 'pistiHeapPisti' : 'pistiHeap', {
      side: names[side]!,
      count: table.capturedCounts[side]!,
      cards: pistis.map((card) => cardName(t, card)).join(', '),
    });
  };
</script>

<section class="over" data-testid="pisti-over">
  <div class="title" role="status">
    <h2 data-testid="pisti-over-title">
      {t('pistiHandOver', { hand: table.hand })}
    </h2>
  </div>
  <div class="heaps">
    {#each sides as side (side)}
      <div class="side" role="group" aria-label={spoken(side)}>
        <p>
          <b>{names[side]}</b>
          {t('cardsCount', { count: table.capturedCounts[side]! })}
        </p>
        <Opened heap={heaps[side]!} {wide} />
      </div>
    {/each}
  </div>
  <table data-testid="pisti-scores">
    <caption>{t('pistiScores', { target: table.target })}</caption>
    <thead>
      <tr>
        <td></td>
        {#each sides as side (side)}<th scope="col">{names[side]}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as { key, of } (key)}
        <tr
          class={{ sum: key === 'pistiThisHand', total: key === 'pistiTotal' }}
        >
          <th scope="row">{t(key)}</th>
          {#each sides as side (side)}<td>{of(side)}</td>{/each}
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="next">
    {#if !table.end}
      <Button
        variant="main"
        big
        disabled={busy}
        testId="pisti-next"
        onclick={ondeal}
      >
        {t('okeyNextHand')}
      </Button>
    {/if}
  </div>
</section>

<style>
  .over {
    --most: min(17dvh, 92px);
    position: relative;
    display: grid;
    grid-template:
      'title sheet' auto
      'heaps sheet' auto
      'next sheet' auto / minmax(0, 540px) minmax(250px, 320px);
    align-content: center;
    justify-content: center;
    gap: clamp(8px, 3.6dvh, 32px) clamp(24px, 6vw, 90px);
    height: 100%;
    padding: 12px clamp(62px, 6vw, 90px);
  }
  .title {
    grid-area: title;
  }
  h2 {
    font-size: clamp(27px, 7dvh, 54px);
  }
  .heaps {
    display: grid;
    grid-area: heaps;
    gap: clamp(8px, 3dvh, 28px);
  }
  .side {
    container-type: inline-size;
  }
  p {
    margin-bottom: 6px;
    font-size: clamp(16px, 2.6dvh, 20px);
  }
  b {
    margin-right: 6px;
    font-size: 1.15em;
  }
  table {
    --grid: 20px;
    grid-area: sheet;
    align-self: center;
    width: 100%;
    padding: 6px 16px 12px;
    border-spacing: 0;
    background-color: #fdfdfb;
    background-image:
      linear-gradient(#d3e0ee 1px, transparent 1px),
      linear-gradient(90deg, #d3e0ee 1px, transparent 1px);
    background-size: var(--grid) var(--grid);
    box-shadow: 0 5px 8px rgb(6 20 32 / 0.45);
    color: #1c3f94;
    font: 24px/40px var(--hand);
    rotate: 1deg;
  }
  caption {
    position: absolute;
    clip-path: inset(50%);
  }
  th {
    font-weight: 400;
    text-align: left;
  }
  thead th,
  tbody td {
    text-align: center;
  }
  thead th {
    overflow-wrap: anywhere;
    line-height: 1.1;
  }
  thead th,
  thead td {
    border-bottom: 2.5px solid #1c3f94;
  }
  tr > :last-child {
    border-left: 2.5px solid #1c3f94;
  }
  .sum > * {
    border-top: 2px solid #1c3f94;
  }
  .total td {
    font-size: 1.35em;
  }
  .next {
    grid-area: next;
    min-height: 60px;
  }
  @media (orientation: portrait) {
    .over {
      --most: min(17vw, 9dvh, 100px);
      grid-template: 'title' auto 'heaps' auto 'sheet' auto 'next' auto / minmax(
          0,
          560px
        );
      gap: clamp(10px, 2.6dvh, 32px);
      padding: 64px 18px 14px;
    }
    .title,
    .next {
      text-align: center;
    }
    table {
      justify-self: center;
      width: min(100%, 360px);
    }
  }
  @media (max-height: 640px) {
    table {
      --grid: 16px;
      font-size: 21px;
      line-height: 32px;
    }
    .next {
      min-height: 48px;
    }
    .next :global(.big) {
      min-height: 48px;
      font-size: 19px;
    }
  }
  @media (orientation: portrait) and (max-height: 640px) {
    .over {
      --most: min(17vw, 8dvh, 100px);
      gap: 9px;
      padding-top: 14px;
    }
    p {
      margin-bottom: 2px;
    }
    table {
      --grid: 14px;
      padding-bottom: 6px;
      line-height: 28px;
    }
  }
</style>
