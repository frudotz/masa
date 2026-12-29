<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import {
    rulesHints,
    rulesInWords,
    type RuleQuestion,
  } from '../catalog/questions';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    questions: readonly RuleQuestion[] | undefined;
    rules: Options;
    /** They are not what this player has said ready to. */
    changed?: boolean;
    hints?: boolean;
  }

  let { questions, rules, changed = false, hints = true }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
</script>

<!-- The rules as they stand, for everybody who did not choose them. -->
{#if questions?.length}
  <div role="status" data-testid="rule-note">
    <p class="here">
      {t('rulesHere', { rules: rulesInWords(questions, rules, t) })}
    </p>
    {#if hints}
      {#each rulesHints(questions, rules) as hint (hint)}
        <p>{t(hint)}</p>
      {/each}
    {/if}
    {#if changed}
      <p class="changed" data-testid="rules-changed">{t('rulesChanged')}</p>
    {/if}
  </div>
{/if}

<style>
  p {
    font-size: 16px;
    line-height: 1.35;
  }
  .here {
    font-size: 20px;
    font-weight: 700;
  }
  .changed {
    margin-top: 6px;
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: var(--red);
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
  }
</style>
