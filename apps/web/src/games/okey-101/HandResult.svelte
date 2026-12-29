<script lang="ts">
  import { formOf, partnerOf, type Okey101View } from '@masa/game-okey-101';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { signed } from './names';
  import Sheet from './Sheet.svelte';

  interface Props {
    table: Okey101View['table'];
    names: readonly string[];
    /** Whose side is told first where partners play. */
    me: number;
    busy: boolean;
    ondeal: () => void;
  }

  /* When a hand is over: what everybody writes down, and why. */
  let { table, names, me, busy, ondeal }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const result = $derived(table.result!);
  const again = $derived(result.reason === 'all-pairs');
  const factor = $derived(
    (result.pairs || result.direct ? 2 : 1) * (result.okey ? 2 : 1),
  );
  const title = $derived(
    again
      ? t('okey101AllPairs')
      : result.winner === null
        ? t('okey101Exhausted')
        : t('okeyWonHand', { player: names[result.winner]! }),
  );
  const note = $derived(
    t(
      again
        ? 'okey101AllPairsBody'
        : factor === 4
          ? 'okey101Fourfold'
          : factor === 2
            ? 'okey101Double'
            : 'okey101Single',
    ),
  );
  const paired = $derived(formOf(table) === 'pairs');
  /** Both sides, the own one first: what the hand brought them and where they stand. */
  const sides = $derived(
    [me, (me + 1) % 4].map((seat) => ({
      seat,
      name: `${names[seat]}, ${names[partnerOf(seat)]}`,
      points: result.points[seat]! + result.points[partnerOf(seat)]!,
      total: table.scores[seat]! + table.scores[partnerOf(seat)]!,
    })),
  );
  function why(seat: number): string {
    if (seat === result.winner) {
      const key = result.pairs
        ? 'okey101WonPairs'
        : result.direct
          ? 'okey101WonDirect'
          : 'okey101Won';
      return t(result.okey ? `${key}Okey` : key);
    }
    if (paired && result.winner !== null && seat === partnerOf(result.winner))
      return t('okey101PartnerWon');
    const mode = table.modes[seat];
    if (!mode) return t('okey101Unopened');
    return t(mode === 'pairs' ? 'okey101LeftPairs' : 'okey101Left', {
      count: table.sizes[seat]!,
    });
  }
  /** Best first, as the winner reads it out. */
  const rows = $derived(
    names
      .map((name, seat) => ({
        name,
        seat,
        fine: table.fines[seat]!,
        points: result.points[seat]!,
      }))
      .sort((a, b) => a.points - b.points),
  );
</script>

<section class="over" data-testid="okey-101-over">
  <div class="words" role="status">
    <h2 data-testid="okey-101-over-title">{title}</h2>
    <p data-testid="okey-101-over-note">{note}</p>
  </div>
  {#if !again}
    <div class="table">
      {#if paired}
        <ul class="sides" data-testid="okey-101-sides">
          {#each sides as { seat, name, points, total } (seat)}
            <li data-side={seat % 2}>
              <span class="name">{name}</span>
              <span class="reason">
                {t('okey101SideTotal', { total: signed(total) })}
              </span>
              <span class="points">{signed(points)}</span>
            </li>
          {/each}
        </ul>
      {/if}
      <ol class="why" data-testid="okey-101-why">
        {#each rows as { name, seat, fine, points } (seat)}
          <li data-seat={seat}>
            <span class="name">{name}</span>
            <span class="reason">
              {why(seat)}{#if fine}, <b>
                  {t('okey101FineShort', { count: fine })}
                </b>{/if}
            </span>
            <span class="points">{signed(points)}</span>
          </li>
        {/each}
      </ol>
    </div>
  {/if}
  <div class="sheet"><Sheet {table} {names} /></div>
  <div class="next">
    {#if !table.end}
      <Button
        variant="main"
        big
        disabled={busy}
        testId="okey-101-next"
        onclick={ondeal}
      >
        {t(again ? 'okey101Redeal' : 'okeyNextHand')}
      </Button>
    {/if}
  </div>
</section>

<style>
  .over {
    display: grid;
    grid-template:
      'words sheet' auto
      'why sheet' auto
      'next sheet' auto / minmax(0, 480px) minmax(300px, 430px);
    align-content: safe center;
    justify-content: center;
    gap: clamp(8px, 3.2dvh, 28px) clamp(24px, 6vw, 90px);
    height: 100%;
    padding: 56px 24px 14px;
    overflow: auto;
  }
  .words {
    grid-area: words;
  }
  h2 {
    font-size: clamp(27px, 6.2dvh, 50px);
    line-height: 1.05;
    overflow-wrap: anywhere;
    text-wrap: balance;
  }
  p {
    margin-top: 6px;
    font-size: clamp(16px, 2.6dvh, 21px);
  }
  .table {
    grid-area: why;
  }
  .sides {
    margin-bottom: clamp(6px, 1.6dvh, 16px);
    border-bottom: 3px double #174536;
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    padding: clamp(3px, 1dvh, 9px) 0;
  }
  li + li {
    border-top: 2px solid #174536;
  }
  .name {
    overflow: hidden;
    font-size: clamp(18px, 2.8dvh, 23px);
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .reason {
    grid-row: 2;
    font-size: clamp(15px, 2.2dvh, 18px);
  }
  .reason b {
    white-space: nowrap;
  }
  .points {
    grid-row: 1 / 3;
    grid-column: 2;
    align-self: center;
    padding-left: 14px;
    font-size: clamp(24px, 4.2dvh, 36px);
    font-weight: 800;
    font-stretch: 88%;
  }
  .sheet {
    grid-area: sheet;
    align-self: center;
    rotate: 0.8deg;
  }
  .next {
    grid-area: next;
    min-height: 60px;
  }
  @media (orientation: portrait) {
    .over {
      grid-template:
        'words' auto
        'why' auto
        'next' auto
        /* The paper grows with every hand, so the button stays above it. */
        'sheet' auto / minmax(0, 520px);
      gap: clamp(8px, 2dvh, 26px);
      padding: 62px 16px 12px;
    }
    .next {
      justify-self: center;
    }
  }
  @media (max-height: 480px) {
    .over {
      grid-template-columns: minmax(0, 1fr) min(300px, 42vw);
      gap: 4px 28px;
      padding: 8px 20px 6px 116px;
    }
    .next,
    .next :global(.big) {
      min-height: 46px;
      font-size: 19px;
    }
    li {
      padding: 1px 0;
    }
  }
</style>
