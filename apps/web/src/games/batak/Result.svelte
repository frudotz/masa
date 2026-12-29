<script lang="ts">
  import type { Table } from '@masa/game-batak';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { preferences } from '../../lib/preferences/preferences';
  import { tLocale } from '../../lib/i18n';
  import { suitNames } from './hand';
  import Sheet from './Sheet.svelte';
  import Trick from './Trick.svelte';
  let {
    table,
    names,
    own,
    me,
    busy,
    ondeal,
  }: {
    table: Table;
    names: readonly string[];
    own: boolean;
    me: number;
    busy: boolean;
    ondeal: () => void;
  } = $props();
  const t = (key: MessageKey, params?: Record<string, string | number>) =>
    tLocale($preferences.locale, key, params);
  const bidder = $derived(table.bidder!);
  const made = $derived(table.result!.points[bidder]! > 0);
  const zero = $derived(table.tricks.some((n, i) => i !== bidder && !n));
</script>

<section data-testid="batak-result">
  <div class="last"><Trick plays={table.played.slice(-4)} {me} {names} /></div>
  <div class="summary" role="status">
    <h2>{t('pistiHandOver', { hand: table.hand })}</h2>
    <b>{t('batakTrump', { suit: t(suitNames[table.trump!]) })}</b>
    <p>
      {t(
        made
          ? own
            ? 'batakMadeYou'
            : 'batakMade'
          : own
            ? 'batakMissYou'
            : 'batakMiss',
        {
          player: names[bidder]!,
          bid: table.bid,
        },
      )}
      {t(zero ? 'batakZero' : 'batakPoints', { bid: table.bid })}
    </p>
  </div>
  <div class="score"><Sheet {table} {names} /></div>
  <div class="next">
    {#if !table.end}<Button
        variant="main"
        big
        disabled={busy}
        testId="batak-next"
        onclick={ondeal}
      >
        {t('okeyNextHand')}
      </Button>{/if}
  </div>
</section>

<style>
  section {
    display: grid;
    height: 100%;
    place-content: center;
    place-items: center;
    grid-template:
      'last score' auto 'summary score' auto 'next score' auto / minmax(
        0,
        430px
      )
      minmax(0, 540px);
    gap: 3dvh 5vw;
    text-align: center;
    padding: 55px 5vw 12px;
  }
  .last {
    grid-area: last;
    width: min(11dvh, 9vw);
    margin-block: min(10dvh, 8vw);
  }
  .score {
    grid-area: score;
    width: 100%;
  }
  .summary {
    grid-area: summary;
    font-size: clamp(16px, 2.6dvh, 21px);
    line-height: 1.24;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
  h2 {
    font-size: clamp(26px, 5dvh, 48px);
  }
  b {
    display: block;
    color: #ffdb89;
    margin: 6px 0;
  }
  .next {
    grid-area: next;
  }
  @media (orientation: portrait) {
    section {
      grid-template: 'last' auto 'summary' auto 'score' auto 'next' auto/minmax(
          0,
          520px
        );
      gap: 3dvh;
      padding: 54px 3vw 10px;
    }
    .last {
      width: min(9dvh, 18vw);
      margin-block: min(8dvh, 16vw);
    }
  }
  @media (max-height: 510px) and (orientation: landscape) {
    section {
      gap: 2dvh 4vw;
      padding-top: 42px;
    }
    .last {
      width: 9dvh;
      margin-block: 8dvh;
    }
    .next :global(.big) {
      min-height: 44px;
      font-size: 18px;
    }
  }
</style>
