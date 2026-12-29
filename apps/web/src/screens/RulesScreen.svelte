<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { GAME_CATALOG, getGameById } from '../catalog/games';
  import { defaultRules } from '../catalog/questions';
  import GamePreview from '../components/GamePreview.svelte';
  import Link from '../components/Link.svelte';
  import Page from '../components/Page.svelte';
  import RuleChoice from '../components/RuleChoice.svelte';
  import RulesText from '../components/RulesText.svelte';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  /** Without a game: all of them to choose from. */
  let { gameId }: { gameId: string | null } = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  const game = $derived(gameId === null ? undefined : getGameById(gameId));
  /** Questions with a text for each answer. */
  const forms = $derived(
    game?.questions?.filter(({ option }) => option.id === 'form') ?? [],
  );
  let chosen = $state.raw<Options>({});
  const rules = $derived({ ...defaultRules(forms), ...chosen });
  $effect(() => {
    if (gameId) chosen = {};
  });
  const others = $derived(GAME_CATALOG.filter((other) => other !== game));
</script>

{#snippet games()}
  <ul class={{ few: game }}>
    {#each others as other (other.gameId)}
      <li>
        <Link
          to="/rules/{other.gameId}"
          class="game"
          testId="rules-{other.gameId}"
        >
          <span class="thing"><GamePreview gameId={other.gameId} /></span>
          <span>{t(other.nameKey)}</span>
        </Link>
      </li>
    {/each}
  </ul>
{/snippet}

<Page
  title={game ? t('rulesTitle', { game: t(game.nameKey) }) : t('navRules')}
  testId="screen-rules"
>
  {#if game}
    <div class="picture"><GamePreview gameId={game.gameId} /></div>
    {#if forms.length}
      <div class="form">
        <RuleChoice
          questions={forms}
          {rules}
          title={false}
          onchange={(next) => (chosen = next)}
        />
      </div>
    {/if}
    {#key game}<RulesText gameId={game.gameId} {rules} />{/key}
    <nav aria-label={t('rulesOthers')}>{@render games()}</nav>
  {:else}
    {@render games()}
  {/if}
</Page>

<style>
  /* The game lies on the corner of the sheet and hangs over its edge. */
  .picture {
    float: right;
    width: 250px;
    margin: -22px -70px 14px 22px;
    rotate: 3deg;
    filter: drop-shadow(0 6px 5px rgb(18 50 43 / 0.34));
  }
  .form {
    margin-bottom: 16px;
  }
  ul {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 26px 28px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-column: span 2;
  }
  /* Three and two, the two in the middle. */
  li:nth-child(4):nth-last-child(2) {
    grid-column: 2 / span 2;
  }
  .few li {
    grid-column: auto;
  }
  .few {
    grid-template-columns: repeat(4, 1fr);
    gap: 14px 20px;
  }
  nav {
    clear: both;
    margin-top: 34px;
    padding-top: 20px;
    border-top: 2px solid var(--ink);
  }
  li :global(.game) {
    display: grid;
    grid-template-rows: 1fr auto;
    gap: 8px;
    align-items: center;
    color: inherit;
    font-size: 21px;
    font-weight: 700;
    text-align: center;
    text-underline-offset: 4px;
  }
  .few :global(.game) {
    font-size: 17px;
  }
  .thing {
    filter: drop-shadow(0 3px 3px rgb(18 50 43 / 0.34));
  }
  @media (max-width: 860px) {
    .picture {
      width: 36%;
      margin: -25px -16px 10px 14px;
    }
    ul:not(.few) {
      grid-template-columns: 1fr 1fr;
      gap: 20px 16px;
    }
    li,
    li:nth-child(4):nth-last-child(2) {
      grid-column: auto;
    }
    li:last-child:nth-child(odd) {
      grid-column: 1 / -1;
      justify-self: center;
      width: calc(50% - 8px);
    }
    li :global(.game) {
      font-size: 18px;
    }
  }
</style>
