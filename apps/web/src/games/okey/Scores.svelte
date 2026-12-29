<script lang="ts">
  import type { OkeyView } from '@masa/game-okey';
  import { shortName } from '../../art/draw';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';

  /* The sheet beside the rack on which somebody writes down the points. */
  let { table, names }: { table: OkeyView['table']; names: readonly string[] } =
    $props();

  const rows = $derived(
    names.map((name, seat) => {
      const { result } = table;
      const lost =
        result && result.winner !== null && result.winner !== seat
          ? result.points
          : 0;
      return { name, seat, lost, points: table.scores[seat]! };
    }),
  );
</script>

<table data-testid="okey-scores">
  <caption>{tLocale($preferences.locale, 'okeyScores')}</caption>
  <tbody>
    {#each rows as { name, seat, lost, points } (seat)}
      <tr data-testid="okey-score-{seat}">
        <th scope="row">{shortName(name, 13)}</th>
        <td class="lost">{lost ? `−${lost}` : ''}</td>
        <td>{points}</td>
      </tr>
    {/each}
  </tbody>
</table>

<style>
  table {
    --grid: 19px;
    width: 100%;
    border-spacing: 0;
    padding: 4px 16px 10px;
    background-color: #fdfdfb;
    background-image:
      linear-gradient(#d3e0ee 1px, transparent 1px),
      linear-gradient(90deg, #d3e0ee 1px, transparent 1px);
    background-size: var(--grid) var(--grid);
    box-shadow: 0 5px 8px rgb(8 26 18 / 0.45);
    color: #1c3f94;
    font: 25px/38px var(--hand);
  }
  caption {
    position: absolute;
    clip-path: inset(50%);
  }
  th {
    font-weight: 400;
    text-align: left;
  }
  td {
    width: 46px;
    text-align: right;
  }
  .lost {
    color: #b3261c;
  }
  @media (max-height: 480px) {
    table {
      --grid: 15px;
      padding-block: 0 4px;
      font-size: 21px;
      line-height: 30px;
    }
  }
</style>
