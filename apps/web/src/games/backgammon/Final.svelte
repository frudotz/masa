<script lang="ts">
  import { optionsOf, type BackgammonView } from '@masa/game-backgammon';
  import { tLocale } from '../../lib/i18n';
  import { preferences } from '../../lib/preferences/preferences';
  import { checkersOf } from '../../art/tavla';
  import TavlaBoard from '../../art/TavlaBoard.svelte';
  import type { FinalProps } from '../types';

  let { view, seat, names }: FinalProps<BackgammonView> = $props();
</script>

<TavlaBoard checkers={checkersOf(view)} flip={seat === 1} />

{#if view.series}
  <p data-testid="tavla-final-score">
    {tLocale($preferences.locale, 'tavlaScore', {
      first: names[0]!,
      a: view.series.score[0],
      second: names[1]!,
      b: view.series.score[1],
      target: optionsOf(view).target,
    })}
  </p>
{/if}
