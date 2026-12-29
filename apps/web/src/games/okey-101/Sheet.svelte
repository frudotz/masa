<script lang="ts">
  import { formOf, partnerOf, type Okey101View } from '@masa/game-okey-101';
  import type { MessageKey } from '@masa/i18n';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { briefName, signed } from './names';
  import { readSheet } from './sheet';

  interface Props {
    table: Okey101View['table'];
    names: readonly string[];
    /** Whose side stands first where partners play. */
    me?: number | undefined;
  }

  /* Squared paper: a column for everybody, a line for every hand, fines in red. */
  let { table, names, me = 0 }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
  const lines = $derived(readSheet(names, table));
  const paired = $derived(formOf(table) === 'pairs');
  /** The columns by seat. Partners stand side by side. */
  const order = $derived(
    paired
      ? [me, partnerOf(me), (me + 1) % 4, partnerOf((me + 1) % 4)]
      : [0, 1, 2, 3],
  );
  const open = $derived(!table.result && table.fines.some((fine) => fine > 0));
</script>

<table data-testid="okey-101-sheet">
  <caption>
    {t(paired ? 'okey101SheetPairsNote' : 'okey101SheetNote', {
      hand: table.hand,
      hands: table.handLimit,
    })}
  </caption>
  <thead>
    <tr>
      <td></td>
      {#each order as seat (seat)}
        <th scope="col">{briefName(names[seat]!, 8)}</th>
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
        {#each order as seat (seat)}
          <td>
            {signed(points[seat]!)}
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
        {#each order as seat (seat)}
          <td>{table.fines[seat] || ''}</td>
        {/each}
      </tr>
    {/if}
  </tbody>
  <tfoot>
    <tr>
      <th scope="row">{t('okey101SheetTotal')}</th>
      {#each order as seat (seat)}
        <td data-testid="okey-101-total-{seat}">
          {signed(table.scores[seat]!)}
        </td>
      {/each}
    </tr>
    {#if paired}
      <tr class="sides">
        <th scope="row">{t('okey101SheetSides')}</th>
        {#each [order[0]!, order[2]!] as seat (seat)}
          <td colspan="2" data-testid="okey-101-side-{seat % 2}">
            {signed(table.scores[seat]! + table.scores[partnerOf(seat)]!)}
          </td>
        {/each}
      </tr>
    {/if}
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
  .sides td {
    text-align: center;
  }
</style>
