<script lang="ts">
  import { doublesForColour, okeyFace, type OkeyView } from '@masa/game-okey';
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import OkeyTile from '../../art/OkeyTile.svelte';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { faceOfTile, tileName } from './names';
  import Scores from './Scores.svelte';
  import WinningRack from './WinningRack.svelte';

  interface Props {
    table: OkeyView['table'];
    names: readonly string[];
    busy: boolean;
    ondeal: () => void;
  }

  /* What lies on the table when a hand is over. */
  let { table, names, busy, ondeal }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const result = $derived(table.result);
  const okey = $derived(okeyFace(table.indicator));
  const winner = $derived(result?.winner ?? null);
  const last = $derived(
    winner === null ? null : (table.discards[winner]!.at(-1) ?? null),
  );
  const title = $derived(
    winner === null
      ? t('okeyDrawn')
      : t('okeyWonHand', { player: names[winner]! }),
  );
  const reason = $derived.by(() => {
    if (!result) return '';
    if (result.reason === 'exhausted') return t('okeyExhausted');
    if (result.reason === 'limit') return t('okeyTurnLimit');
    const key = result.pairs
      ? result.okey
        ? 'okeyWonBoth'
        : 'okeyWonPairs'
      : result.okey
        ? 'okeyWonOkey'
        : 'okeyWonPlain';
    return t(key, { points: result.points });
  });
  const spoken = $derived(
    t('okeySets', {
      sets: (result?.sets ?? [])
        .map((set) => set.map((tile) => tileName(t, tile, okey)).join(' '))
        .join('; '),
    }),
  );
</script>

<section class="over" data-testid="okey-over">
  <div class="words" role="status">
    <h2 data-testid="okey-over-title">{title}</h2>
    <p data-testid="okey-over-reason">{reason}</p>
    {#if winner !== null && doublesForColour(table)}
      <p>{t('okeyColourHand')}</p>
    {/if}
  </div>
  {#if winner !== null}
    <div class="rack">
      <WinningRack {table} label={spoken} />
      <!-- The last tile, thrown on the indicator. -->
      <div class="middle">
        <span><OkeyTile face={faceOfTile(table.indicator)} /></span>
        {#if last !== null}
          <span class="last">
            <OkeyTile face={faceOfTile(last)} wild={last % 52 === okey} />
          </span>
        {/if}
      </div>
    </div>
  {/if}
  <div class="scores"><Scores {table} {names} /></div>
  <div class="next">
    {#if !table.end}
      <Button
        variant="main"
        big
        disabled={busy}
        testId="okey-next"
        onclick={ondeal}
      >
        {t('okeyNextHand')}
      </Button>
    {/if}
  </div>
</section>

<style>
  .over {
    /* Rack and last tile side by side, then the sheet of paper. */
    --t: min(5.1vw, 13.5dvh, 76px);
    display: grid;
    grid-template:
      'words words' auto
      'rack scores' auto
      'next scores' auto / auto minmax(240px, 300px);
    align-content: center;
    justify-content: center;
    gap: clamp(8px, 3.4dvh, 30px) clamp(20px, 4vw, 60px);
    height: 100%;
    padding: 52px 20px 10px;
  }
  .words {
    grid-area: words;
  }
  h2 {
    font-size: clamp(27px, 6.4dvh, 52px);
    overflow-wrap: anywhere;
  }
  p {
    margin-top: 4px;
    font-size: clamp(17px, 2.8dvh, 22px);
  }
  .rack {
    display: flex;
    grid-area: rack;
    align-items: center;
    gap: calc(var(--t) * 0.5);
  }
  .middle {
    position: relative;
    width: var(--t);
  }
  .middle span {
    display: block;
    filter: drop-shadow(0 3px 2px rgb(8 26 18 / 0.45));
  }
  .last {
    position: absolute;
    top: 22%;
    left: 16%;
    width: 100%;
    rotate: 8deg;
  }
  .scores {
    grid-area: scores;
    align-self: center;
    rotate: 1.2deg;
  }
  .next {
    grid-area: next;
    min-height: 60px;
  }
  @media (orientation: portrait) {
    .over {
      --t: min(10.3vw, 7dvh, 78px);
      grid-template: 'words' auto 'rack' auto 'scores' auto 'next' auto / minmax(
          0,
          1fr
        );
      justify-items: center;
      gap: clamp(14px, 3dvh, 34px);
      padding: 60px 12px 12px;
      text-align: center;
    }
    .rack {
      flex-direction: column;
    }
    .middle {
      left: -8%;
    }
    .scores {
      width: min(86%, 380px);
    }
  }
  @media (max-height: 480px) {
    .next :global(.big) {
      min-height: 48px;
      font-size: 19px;
    }
    .next {
      min-height: 48px;
    }
  }
</style>
