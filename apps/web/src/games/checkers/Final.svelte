<script lang="ts">
  import type { CheckersView } from '@masa/game-checkers';
  import CheckersBoard from '../../art/CheckersBoard.svelte';
  import { piecesOf } from '../../art/squares';
  import type { FinalProps } from '../types';

  let { view, seat }: FinalProps<CheckersView> = $props();
</script>

<CheckersBoard pieces={piecesOf(view.board)} flip={seat === 1} />
