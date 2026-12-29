<script lang="ts">
  import type { Okey101View } from '@masa/game-okey-101';
  import type { MessageKey } from '@masa/i18n';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { briefName, signed } from './names';
  import { readSheet } from './sheet';

  interface Props {
    table: Okey101View['table'];
    names: readonly string[];
  }

  /* Squared paper: a column for everybody, a line for every hand, fines in red. */
  let { table, names }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
  const lines = $derived(readSheet(names, table));
  const open = $derived(!table.result && table.fines.some((fine) => fine > 0));
</script>

<table data-testid="okey-101-sheet">
  <caption>
    {t('okey101SheetNote', { hand: table.hand, hands: table.handLimit })}
  </caption>
  <thead>
    <tr>
      <td></td>
      {#each names as name, seat (seat)}
        <th scope="col">{briefName(name, 8)}</th>
      {/each}
    </tr>
  </thead>
  <tbody>
    {#each lines as { hand, points, fines } (hand)}
      <tr data-hand={hand}>
        <th scope="row">
          {hand === 0
            ? t('okey101SheetBefore')
            : t('okey101SheetHand', { hand })}
        </th>
        {#each points as count, seat (seat)}
          <td>
            {signed(count)}
            {#if fines[seat]}
              <small>
                <span class="sr-only">
                  {t('okey101FineShort', { count: fines[seat]! })}
                </span>
                <span aria-hidden="true">+{fines[seat]}</span>
              </small>
            {/if}
          </td>
        {/each}
      </tr>
    {/each}
    {#if open}
      <tr class="fines">
        <th scope="row">{t('okey101SheetFines')}</th>
        {#each table.fines as fine, seat (seat)}
          <td>{fine || ''}</td>
        {/each}
      </tr>
    {/if}
  </tbody>
  <tfoot>
    <tr>
      <th scope="row">{t('okey101SheetTotal')}</th>
      {#each table.scores as score, seat (seat)}
        <td data-testid="okey-101-total-{seat}">{signed(score)}</td>
      {/each}
    </tr>
  </tfoot>
</table>

<style>
  table {
    --grid: 15px;
    width: 100%;
    table-layout: fixed;
    border-spacing: 0;
    padding: 0 8px 15px;
    background-color: #fdfdfb;
    background-image:
      linear-gradient(#d3e0ee 1px, transparent 1px),
      linear-gradient(90deg, #d3e0ee 1px, transparent 1px);
    background-size: var(--grid) var(--grid);
    box-shadow: 0 5px 8px rgb(8 26 18 / 0.45);
    color: #1c3f94;
    font: 21px/30px var(--hand);
    text-align: right;
  }
  caption {
    padding: 0 8px;
    background: #fdfdfb;
    font-size: 17px;
    text-align: left;
  }
  th {
    font-weight: 400;
  }
  thead th {
    overflow: hidden;
    border-bottom: 2px solid #1c3f94;
    white-space: nowrap;
  }
  thead td {
    border-bottom: 2px solid #1c3f94;
  }
  tbody th,
  tfoot th {
    text-align: left;
    white-space: nowrap;
  }
  td {
    position: relative;
    white-space: nowrap;
  }
  small {
    position: absolute;
    top: 9px;
    right: 0;
    color: #b3261c;
    font-size: 14px;
  }
  td:has(small) {
    line-height: 22px;
  }
  .fines {
    color: #b3261c;
  }
  tfoot td,
  tfoot th {
    border-top: 2px solid #1c3f94;
    font-size: 25px;
  }
  tfoot th {
    font-size: 21px;
  }
</style>
