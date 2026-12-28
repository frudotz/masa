<script lang="ts">
  import { inCheck, type ChessView } from '@masa/game-chess';
  import ChessBoard from '../../art/ChessBoard.svelte';
  import { piecesOf } from '../../art/squares';
  import type { FinalProps } from '../types';

  let { view, seat }: FinalProps<ChessView> = $props();
  const king = $derived(view.board.indexOf(view.turn === 0 ? 'K' : 'k'));
</script>

<ChessBoard
  pieces={piecesOf(view.board)}
  flip={seat === 1}
  check={inCheck(view) ? king : null}
/>
