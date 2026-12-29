<script lang="ts">
  import type { Table } from '@masa/game-batak';
  import type { MessageKey } from '@masa/i18n';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { shortName } from '../../art/draw';
  let {
    table,
    names,
    small = false,
  }: { table: Table; names: readonly string[]; small?: boolean } = $props();
  const id = $props.id();
  const t = (key: MessageKey) => tLocale($preferences.locale, key);
  const rows = $derived([
    ...(!small && table.result
      ? ([
          {
            key: 'batakBid',
            values: table.players.map((_, i) =>
              i === table.bidder ? table.bid : '–',
            ),
          },
          { key: 'batakTricks', values: table.tricks },
          { key: 'pistiThisHand', values: table.result.points },
        ] as const)
      : []),
    { key: 'pistiTotal', values: table.scores } as const,
  ]);
  function heading(name: string) {
    const bot = /^Masa Bot (\d+)$/.exec(name);
    return bot
      ? (small ? 'B' : 'Bot ') + bot[1]
      : shortName(name, small ? 3 : 8);
  }
</script>

<div class={['paper', { small }]} data-testid="batak-sheet">
  <svg width="100%" height="100%" aria-hidden="true">
    <pattern
      {id}
      width={small ? 10 : 18}
      height={small ? 10 : 18}
      patternUnits="userSpaceOnUse"
    >
      <path
        d={small ? 'M10 0H0V10' : 'M18 0H0V18'}
        stroke="#bfd3e8"
        fill="none"
      />
    </pattern>
    <rect width="100%" height="100%" fill="url(#{id})" />
  </svg>
  <table aria-label={t('batakSheet')}>
    <thead>
      <tr>
        {#if !small}<td></td>{/if}
        {#each names as name, i (i)}<th scope="col" aria-label={name}>
            {heading(name)}
          </th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.key)}
        <tr>
          {#if !small}<th scope="row">{t(row.key)}</th>{/if}
          {#each row.values as value, i (i)}<td
              class={{ loss: Number(value) < 0 }}
            >
              {value}
            </td>{/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .paper {
    position: relative;
    background: #fffef8;
    color: #153d8b;
    box-shadow: 1px 3px 5px #061d1d70;
    padding: 2% 2% 3%;
    rotate: -1deg;
    container-type: inline-size;
  }
  svg {
    position: absolute;
    inset: 0;
    z-index: -1;
  }
  table {
    width: 100%;
    border-spacing: 0;
    table-layout: fixed;
    font: clamp(15px, 5cqw, 29px)/1.42 var(--hand);
    text-align: center;
  }
  th {
    font-weight: 400;
    overflow-wrap: anywhere;
  }
  tr > * {
    padding: 0 2px;
  }
  tr > * + * {
    border-left: 2px solid;
  }
  thead th {
    font-size: 0.9em;
    line-height: 1.05;
    padding-bottom: 0.28em;
  }
  thead tr > * {
    border-bottom: 2px solid #153d8b;
  }
  tbody tr:last-child > * {
    border-top: 2px solid #153d8b;
  }
  tbody tr:last-child td {
    font-size: 1.32em;
  }
  tbody th {
    text-align: left;
  }
  td.loss {
    color: #a1251a;
    border-left-color: #153d8b;
  }
  .small {
    rotate: 2deg;
    padding: 4px;
  }
  .small table {
    font-size: clamp(12px, 11cqw, 23px);
    line-height: 1.12;
  }
  .small tbody tr:last-child > * {
    border-top: 0;
  }
  .small tr > * + * {
    border-left-width: 1.5px;
  }
</style>
