<script lang="ts">
  import type { BatakView } from '@masa/game-batak';
  import type { FinalProps } from '../types';
  import Sheet from './Sheet.svelte';
  let { view, seat, names }: FinalProps<BatakView> = $props();
</script>

<Sheet table={view.table} {names} own={seat} />
