<script lang="ts">
  import { preferences } from '../../lib/preferences.svelte.ts';
  import { t } from '../../lib/i18n.ts';
  import type { GameModuleProps } from '../manifests.ts';

  let { roomCode, mode }: GameModuleProps = $props();
</script>

<section class="panel" data-game-module="race-board" data-mode={mode} data-room={roomCode ?? ''}>
  <h2 class="title">{t(preferences.locale, 'raceStubTitle')}</h2>
  <p class="muted">{t(preferences.locale, 'raceStubNote')}</p>
</section>

<style>
  .title {
    font-size: 1.125rem;
    margin-bottom: 0.5rem;
  }
</style>
