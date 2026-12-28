<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, Dialog } from '@masa/ui/components';
  import type { GameManifest } from '../catalog/games';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import RulesText from './RulesText.svelte';

  interface Props {
    game: GameManifest;
    open: boolean;
    onclose: () => void;
  }

  let { game, open, onclose }: Props = $props();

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
  <RulesText gameId={game.gameId} />
  {#snippet actions()}
    <Button testId="rules-close" onclick={onclose}>{t('actionClose')}</Button>
  {/snippet}
</Dialog>
