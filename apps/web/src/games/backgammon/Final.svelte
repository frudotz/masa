<script lang="ts">
  import type { BackgammonView } from '@masa/game-backgammon';
  import { checkersOf } from '../../art/tavla';
  import TavlaBoard from '../../art/TavlaBoard.svelte';
  import type { FinalProps } from '../types';

  let { view, seat }: FinalProps<BackgammonView> = $props();
</script>

<TavlaBoard checkers={checkersOf(view)} flip={seat === 1} />
