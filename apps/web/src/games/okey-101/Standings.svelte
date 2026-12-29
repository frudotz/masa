<script lang="ts">
  import type { Okey101View } from '@masa/game-okey-101';
  import type { FinalProps } from '../types';
  import Sheet from './Sheet.svelte';

  let { view, names }: FinalProps<Okey101View> = $props();
</script>

<Sheet table={view.table} {names} />
