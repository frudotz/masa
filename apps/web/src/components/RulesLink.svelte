<script lang="ts">
  import type { Options } from '@masa/game-sdk';
  import { Button } from '@masa/ui/components';
  import type { GameManifest } from '../catalog/games';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import RulesDialog from './RulesDialog.svelte';

  /* The rules over the room, so that nobody has to leave it to read them. */
  let { game, rules = null }: { game: GameManifest; rules?: Options | null } =
    $props();
  let open = $state(false);
</script>

<Button variant="quiet" testId="rules-open" onclick={() => (open = true)}>
  {tLocale($preferences.locale, 'navRules')}
</Button>
<RulesDialog {game} {rules} {open} onclose={() => (open = false)} />
