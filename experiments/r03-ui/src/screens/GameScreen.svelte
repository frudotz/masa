<script lang="ts">
  import { getManifestById, type LazyGameModule } from '../games/manifests.ts';
  import { preferences } from '../lib/preferences.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { t } from '../lib/i18n.ts';

  let {
    gameId,
    roomCode,
    mode
  }: {
    readonly gameId: string;
    readonly roomCode: string | null;
    readonly mode: string;
  } = $props();

  let loadedModule = $state<LazyGameModule | null>(null);
  let loadError = $state<boolean>(false);
  let loading = $state<boolean>(true);

  const manifest = $derived(getManifestById(gameId));

  $effect(() => {
    const currentManifest = manifest;
    loadedModule = null;
    loadError = false;
    if (!currentManifest) {
      loading = false;
      loadError = true;
      return;
    }

    let cancelled = false;
    loading = true;
    currentManifest
      .moduleLoader()
      .then((mod) => {
        if (cancelled) return;
        loadedModule = mod;
        loading = false;
      })
      .catch(() => {
        if (cancelled) return;
        loadError = true;
        loading = false;
      });

    return () => {
      cancelled = true;
    };
  });
</script>

<section class="game-screen" aria-labelledby="game-heading">
  <div class="game-header">
    <h1 id="game-heading">
      {manifest ? t(preferences.locale, manifest.displayNameKey) : gameId}
    </h1>
    <div class="header-links">
      {#if roomCode}
        <button type="button" class="btn btn-ghost" onclick={() => router.navigate(`/room/${roomCode}`)}>
          {t(preferences.locale, 'gameBackToLobby')} ({roomCode})
        </button>
      {/if}
      <button type="button" class="btn btn-ghost" onclick={() => router.navigate('/')}>
        {t(preferences.locale, 'gameBackToCatalogue')}
      </button>
    </div>
  </div>

  {#if loading}
    <p class="panel muted" role="status">{t(preferences.locale, 'gameLoading')}</p>
  {:else if loadError || !loadedModule}
    <div class="panel error-box" role="alert">
      <p>{t(preferences.locale, 'gameLoadError')}</p>
    </div>
  {:else}
    <loadedModule.Component {roomCode} {mode} />
  {/if}
</section>

<style>
  .game-screen {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  .game-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .game-header h1 {
    font-size: 1.25rem;
    font-weight: 600;
  }

  .header-links {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .error-box {
    border-color: var(--danger);
    background-color: var(--danger-bg);
  }
</style>
