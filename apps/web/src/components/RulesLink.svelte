<script lang="ts">
  import { Button } from '@masa/ui/components';
  import type { GameManifest } from '../catalog/games';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import RulesDialog from './RulesDialog.svelte';

  /* The rules over the room, so that nobody has to leave it to read them. */
  let { game }: { game: GameManifest } = $props();
  let open = $state(false);
</script>

<Button variant="quiet" testId="rules-open" onclick={() => (open = true)}>
  {tLocale($preferences.locale, 'navRules')}
</Button>
<RulesDialog {game} {open} onclose={() => (open = false)} />
