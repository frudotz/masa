<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { hasTiles } from '../catalog/games';
  import { cardColours, cardShapes, colourOrder } from '../art/cards';
  import { discArt } from '../art/checkers';
  import { checkerArt } from '../art/tavla';
  import { tileColours, tileShapes } from '../art/okey';
  import { suitColours, suitShapes, type PackSuit } from '../art/pack';
  import { pen } from '../art/notebook';
  import { raceColours } from '../art/race';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { loadRules, textFor } from '../lib/rules';

  let { gameId, rules = null }: { gameId: string; rules?: Options | null } =
    $props();

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
  const colours = ['red', 'yellow', 'blue', 'black'] as const;
  const suits: readonly PackSuit[] = ['hearts', 'spades', 'diamonds', 'clubs'];
  const texts = $derived(loadRules($preferences.locale));
</script>

<!-- Each game counts its rules with something of its own. -->
{#snippet mark(i: number)}
  <svg viewBox="-60 -60 120 120" aria-hidden="true">
    {#if gameId === 'race-board'}
      {const { fill } = $derived(raceColours[i % 4]!)}
      <circle r="42" {fill} stroke="#16211f" stroke-width="9" />
    {:else if gameId === 'color-cards'}
      {const colour = $derived(colourOrder[i % 4]!)}
      <path d={cardShapes[colour]} fill={cardColours[colour].fill} />
    {:else if gameId === 'checkers'}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html discArt(i % 2 ? 'b' : 'w')}
    {:else if gameId === 'backgammon'}
      <!-- eslint-disable-next-line svelte/no-at-html-tags -- our own constant drawing -->
      {@html checkerArt(i % 2 ? 1 : 0)}
    {:else if hasTiles(gameId)}
      {const colour = $derived(colours[i % 4]!)}
      <path
        transform="scale(3.4)"
        d={tileShapes[colour]}
        fill={tileColours[colour]}
      />
    {:else if gameId === 'pisti' || gameId === 'batak'}
      {const suit = $derived(suits[i % 4]!)}
      <path d={suitShapes[suit]} fill={suitColours[suit]} />
    {:else if gameId === 'fleet'}
      <path
        d="M-34-36L36 34M32-38L-36 38"
        stroke={pen.red}
        stroke-width="13"
        stroke-linecap="round"
      />
    {:else}
      <path
        d="M-42-42H42V42H-42z"
        fill="#fff"
        stroke="#16211f"
        stroke-width="6"
      />
      <path d="M-42-42H0V0H-42zM0 0H42V42H0z" fill="#16211f" />
    {/if}
  </svg>
{/snippet}

{#await texts}
  <p role="status">{t('tableLoading')}</p>
{:then all}
  {const text = $derived(textFor(all, gameId, rules))}
  {#if text}
    <div class="rules" data-testid="rules-text">
      <p class="goal">{text.goal}</p>
      <ul>
        {#each text.rules as rule, i (i)}
          <li>{@render mark(i)}{rule}</li>
        {/each}
      </ul>
      <h2>{text.mixedTitle}</h2>
      <ul>
        {#each text.mixed as rule, i (i)}
          <li>{@render mark(i)}{rule}</li>
        {/each}
      </ul>
    </div>
  {:else}
    <p data-testid="rules-missing">{t('rulesMissing')}</p>
  {/if}
{:catch}
  <p role="alert">{t('tableLoadError')}</p>
{/await}

<style>
  .rules {
    max-width: 62ch;
  }
  .goal {
    margin-bottom: 18px;
    font-size: 23px;
    font-weight: 700;
    line-height: 1.3;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    position: relative;
    padding-left: 34px;
    line-height: 1.5;
  }
  li + li {
    margin-top: 11px;
  }
  svg {
    position: absolute;
    top: 3px;
    left: 0;
    width: 20px;
    overflow: visible;
  }
  h2 {
    margin: 28px 0 12px;
    font-size: 24px;
  }
</style>
