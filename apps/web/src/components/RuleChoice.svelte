<script lang="ts">
  import type { Options, OptionValue } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { rulesHints, type RuleQuestion } from '../catalog/questions';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    questions: readonly RuleQuestion[];
    rules: Options;
    /** On the page with the rules the question stands alone. */
    title?: boolean;
    onchange: (rules: Options) => void;
  }

  let { questions, rules, title = true, onchange }: Props = $props();

  const uid = $props.id();
  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
  const choose = (id: string, value: OptionValue) =>
    onchange({ ...rules, [id]: value });
</script>

<!-- What is agreed before the cards are dealt. The usual way is chosen already. -->
<div class="rules" data-testid="rule-choice">
  {#if title}<h2>{t('rulesAsk')}</h2>{/if}
  {#each questions as { option, ask, answers } (option.id)}
    <fieldset class={{ many: option.values.length > 2 }}>
      <legend>{t(ask)}</legend>
      <div class="answers">
        {#each option.values as value (value)}
          <label>
            <input
              type="radio"
              name="{uid}-{option.id}"
              {value}
              checked={rules[option.id] === value}
              data-testid="rule-{option.id}-{value}"
              onchange={() => choose(option.id, value)}
            />
            <span>{t(answers[String(value)]!.label)}</span>
          </label>
        {/each}
      </div>
      {#each rulesHints([{ option, ask, answers }], rules) as hint (hint)}
        <p role="status" data-testid="rule-hint">{t(hint)}</p>
      {/each}
    </fieldset>
  {/each}
</div>

<style>
  h2 {
    margin-bottom: 4px;
    font-size: 22px;
  }
  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  fieldset + fieldset {
    margin-top: 4px;
  }
  legend {
    float: left;
    margin-right: 18px;
    padding: 0;
    font-size: 17px;
    line-height: 44px;
  }
  .answers {
    display: flex;
    flex-wrap: wrap;
    gap: 0 20px;
  }
  .many legend {
    float: none;
    line-height: 26px;
  }
  .many .answers {
    gap: 0 clamp(10px, 4vw, 20px);
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 44px;
    min-height: 44px;
    font-size: 18px;
    cursor: pointer;
  }
  input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--ink);
    cursor: pointer;
  }
  input:checked + span {
    font-weight: 700;
  }
  p {
    clear: both;
    font-size: 16px;
    line-height: 1.35;
  }
</style>
