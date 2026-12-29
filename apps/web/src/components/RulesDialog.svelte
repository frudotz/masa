<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog } from '@masa/ui/components';
  import type { GameManifest } from '../catalog/games';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import RuleNote from './RuleNote.svelte';
  import RulesText from './RulesText.svelte';

  interface Props {
    game: GameManifest;
    /** The house rules of this table. */
    rules?: Options | null;
    open: boolean;
    onclose: () => void;
  }

  let { game, rules = null, open, onclose }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
</script>

<Dialog
  {open}
  wide
  title={t('rulesTitle', { game: t(game.nameKey) })}
  closeLabel={t('actionClose')}
  testId="rules-dialog"
  {onclose}
>
  {#if rules}
    <div class="here">
      <RuleNote questions={game.questions} {rules} hints={false} />
    </div>
  {/if}
  <RulesText gameId={game.gameId} {rules} />
  {#snippet actions()}
    <Button testId="rules-close" onclick={onclose}>{t('actionClose')}</Button>
  {/snippet}
</Dialog>

<style>
  .here:not(:empty) {
    margin-bottom: 10px;
  }
</style>
