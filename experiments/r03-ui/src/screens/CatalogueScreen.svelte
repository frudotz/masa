<script lang="ts">
  import { GAME_MANIFESTS, type GameManifest } from '../games/manifests.ts';
  import { preferences } from '../lib/preferences.svelte.ts';
  import { router } from '../lib/router.svelte.ts';
  import { t } from '../lib/i18n.ts';

  let searchQuery = $state('');
  let playerFilter = $state<'all' | '2' | '3plus'>('all');
  let joinCode = $state('');

  const filteredGames = $derived.by(() => {
    const query = searchQuery.trim().toLowerCase();
    const loc = preferences.locale;
    return GAME_MANIFESTS.filter((manifest) => {
      if (playerFilter === '2' && !(manifest.minPlayers <= 2 && manifest.maxPlayers >= 2)) {
        return false;
      }
      if (playerFilter === '3plus' && manifest.maxPlayers < 3) {
        return false;
      }
      if (!query) return true;
      const name = t(loc, manifest.displayNameKey).toLowerCase();
      const desc = t(loc, manifest.descriptionKey).toLowerCase();
      return name.includes(query) || desc.includes(query) || manifest.gameId.includes(query);
    });
  });

  function formatPlayers(manifest: GameManifest): string {
    const loc = preferences.locale;
    if (manifest.minPlayers === manifest.maxPlayers) {
      return t(loc, 'playersExact', { min: manifest.minPlayers });
    }
    return t(loc, 'playersRange', { min: manifest.minPlayers, max: manifest.maxPlayers });
  }

  function formatModes(manifest: GameManifest): string {
    const loc = preferences.locale;
    const labels: string[] = [];
    if (manifest.supportedModes.localBot) labels.push(t(loc, 'modeLocalBot'));
    if (manifest.supportedModes.localHotseat) labels.push(t(loc, 'modeLocalHotseat'));
    if (manifest.supportedModes.online) labels.push(t(loc, 'modeOnline'));
    if (manifest.supportedModes.lateJoin) labels.push(t(loc, 'modeLateJoin'));
    return labels.join(' · ');
  }

  function handleJoinSubmit(event: SubmitEvent): void {
    event.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const code = cleaned.length >= 2 ? cleaned.slice(0, 12) : 'K7M2';
    router.navigate(`/room/${code}`);
  }
</script>

<section class="catalogue" aria-labelledby="catalogue-heading">
  <div class="catalogue-header">
    <h1 id="catalogue-heading">{t(preferences.locale, 'catalogueTitle')}</h1>
    <button
      type="button"
      class="btn btn-primary"
      onclick={() => router.navigate('/room/K7M2')}
      data-testid="create-room-btn"
    >
      {t(preferences.locale, 'createRoomButton')}
    </button>
  </div>

  <div class="toolbar panel">
    <div class="field">
      <label for="catalogue-search" class="field-label">
        {t(preferences.locale, 'searchLabel')}
      </label>
      <input
        id="catalogue-search"
        type="search"
        class="input"
        bind:value={searchQuery}
        placeholder={t(preferences.locale, 'searchPlaceholder')}
      />
    </div>

    <div class="field">
      <label for="catalogue-players" class="field-label">
        {t(preferences.locale, 'playersFilterLabel')}
      </label>
      <select id="catalogue-players" class="select" bind:value={playerFilter}>
        <option value="all">{t(preferences.locale, 'playersAll')}</option>
        <option value="2">{t(preferences.locale, 'playersTwo')}</option>
        <option value="3plus">{t(preferences.locale, 'playersThreePlus')}</option>
      </select>
    </div>

    <form class="field join-form" onsubmit={handleJoinSubmit}>
      <label for="join-room-code" class="field-label">
        {t(preferences.locale, 'joinRoomTitle')}
      </label>
      <div class="join-row">
        <input
          id="join-room-code"
          type="text"
          class="input mono"
          bind:value={joinCode}
          placeholder={t(preferences.locale, 'joinRoomPlaceholder')}
          maxlength="12"
        />
        <button type="submit" class="btn">{t(preferences.locale, 'joinRoomButton')}</button>
      </div>
    </form>
  </div>

  {#if filteredGames.length === 0}
    <p class="muted">{t(preferences.locale, 'noGamesMatch')}</p>
  {:else}
    <div class="game-grid" data-testid="catalogue-grid">
      {#each filteredGames as manifest (manifest.gameId)}
        <article class="game-card panel" data-game-card={manifest.gameId}>
          <div class="card-head">
            <h2 class="card-title">{t(preferences.locale, manifest.displayNameKey)}</h2>
            <span class="muted card-meta">{formatPlayers(manifest)}</span>
          </div>
          <p class="card-desc muted">{t(preferences.locale, manifest.descriptionKey)}</p>
          <p class="card-modes">
            <span>{formatModes(manifest)}</span>
            <span class="muted">
              · {t(preferences.locale, manifest.hiddenInformation ? 'hiddenInfoYes' : 'hiddenInfoNo')}
            </span>
          </p>
          <div class="card-actions">
            {#if manifest.supportedModes.localBot}
              <button
                type="button"
                class="btn btn-primary"
                onclick={() => router.navigate(`/play/${manifest.gameId}?mode=bot`)}
                data-testid={`play-bot-${manifest.gameId}`}
              >
                {t(preferences.locale, 'playLocalBot')}
              </button>
            {/if}
            {#if manifest.supportedModes.localHotseat}
              <button
                type="button"
                class="btn"
                onclick={() => router.navigate(`/play/${manifest.gameId}?mode=hotseat`)}
                data-testid={`play-hotseat-${manifest.gameId}`}
              >
                {t(preferences.locale, 'playLocalHotseat')}
              </button>
            {/if}
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .catalogue {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .catalogue-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .catalogue-header h1 {
    font-size: 1.375rem;
    font-weight: 600;
  }

  .toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }

  @media (min-width: 720px) {
    .toolbar {
      grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr) minmax(0, 1.2fr);
      align-items: end;
    }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    min-width: 0;
  }

  .field-label {
    font-size: 0.875rem;
    color: var(--text-secondary);
  }

  .join-row {
    display: flex;
    gap: 0.5rem;
    min-width: 0;
  }

  .join-row .btn {
    flex-shrink: 0;
  }

  .game-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.875rem;
  }

  @media (min-width: 640px) {
    .game-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (min-width: 1024px) {
    .game-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .game-card {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }

  .card-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .card-title {
    font-size: 1.0625rem;
    font-weight: 600;
  }

  .card-meta,
  .card-desc,
  .card-modes {
    font-size: 0.875rem;
  }

  .card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: auto;
    padding-top: 0.375rem;
  }
</style>
