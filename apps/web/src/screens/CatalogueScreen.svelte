<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import {
    Button,
    Card,
    NoticeBanner,
    SelectField,
    TextField,
  } from '@masa/ui/components';
  import { GAME_CATALOG, type GameManifest } from '../catalog/games';
  import GameEmblem from '../components/GameEmblem.svelte';
  import { connection } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  let searchQuery = $state('');
  let playerFilter = $state<'all' | '2' | '3-4' | '5+'>('all');
  let modeFilter = $state<'all' | 'online' | 'local'>('all');
  let joinCode = $state('');
  let joinName = $state(preferences.getSnapshot().nickname);
  let joinError = $state<string | undefined>(undefined);

  const playerOptions = $derived([
    { value: 'all', label: t('cataloguePlayersAll') },
    { value: '2', label: t('cataloguePlayers2') },
    { value: '3-4', label: t('cataloguePlayers3to4') },
    { value: '5+', label: t('cataloguePlayers5plus') },
  ]);

  const modeOptions = $derived([
    { value: 'all', label: t('catalogueModeAll') },
    { value: 'online', label: t('catalogueModeOnline') },
    { value: 'local', label: t('catalogueModeLocal') },
  ]);

  const filteredGames = $derived.by(() => {
    const query = searchQuery.trim().toLocaleLowerCase($preferences.locale);
    return GAME_CATALOG.filter((game) => {
      if (query) {
        const title = t(game.nameKey).toLocaleLowerCase($preferences.locale);
        const desc = t(game.descriptionKey).toLocaleLowerCase(
          $preferences.locale,
        );
        if (!title.includes(query) && !desc.includes(query)) {
          return false;
        }
      }
      if (
        playerFilter === '2' &&
        (game.minPlayers > 2 || game.maxPlayers < 2)
      ) {
        return false;
      }
      if (
        playerFilter === '3-4' &&
        (game.maxPlayers < 3 || game.minPlayers > 4)
      ) {
        return false;
      }
      if (playerFilter === '5+' && game.maxPlayers < 5) {
        return false;
      }
      if (modeFilter === 'online' && !game.supportedModes.online) {
        return false;
      }
      if (
        modeFilter === 'local' &&
        !game.supportedModes.bots &&
        !game.supportedModes.hotseat
      ) {
        return false;
      }
      return true;
    });
  });

  function formatPlayerCount(game: GameManifest): string {
    if (game.minPlayers === game.maxPlayers) {
      return t('cataloguePlayerExact', { count: game.minPlayers });
    }
    return t('cataloguePlayerRange', {
      min: game.minPlayers,
      max: game.maxPlayers,
    });
  }

  function infoLabel(game: GameManifest): string {
    if (game.hiddenInformation === 'trusted-dealer') {
      return t('catalogueInfoHiddenDealer');
    }
    if (game.hiddenInformation === 'per-player-commit') {
      return t('catalogueInfoHiddenOwn');
    }
    return t('catalogueInfoOpen');
  }

  async function handleCreateRoom(gameId: string): Promise<void> {
    const name = joinName.trim() || $preferences.nickname;
    preferences.setNickname(name);
    const code = await connection.adapter.createRoom({
      gameId,
      playerName: name,
    });
    router.navigate(`/room/${code}`);
  }

  function handlePlayLocal(gameId: string): void {
    const name = joinName.trim() || $preferences.nickname;
    preferences.setNickname(name);
    connection.adapter.startLocalMatch({ gameId, playerName: name });
    router.navigate(`/table/${gameId}`);
  }

  function handleJoinSubmit(event: { preventDefault(): void }): void {
    event.preventDefault();
    const cleaned = joinCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (cleaned.length < 4) {
      joinError = t('catalogueQuickJoinError');
      return;
    }
    joinError = undefined;
    const name = joinName.trim() || $preferences.nickname;
    preferences.setNickname(name);
    router.navigate(`/room/${cleaned}?join=1&game=color-cards`);
  }

  function resetFilters(): void {
    searchQuery = '';
    playerFilter = 'all';
    modeFilter = 'all';
  }
</script>

<div class="catalogue-page" data-testid="screen-catalogue">
  <header class="page-hero">
    <div>
      <h1>{t('catalogueTitle')}</h1>
      <p class="muted hero-sub">{t('catalogueSubtitle')}</p>
    </div>
    <Button
      variant="primary"
      testId="hero-create-room-btn"
      onclick={() => handleCreateRoom('color-cards')}
    >
      {t('actionCreateRoom')}
    </Button>
  </header>

  <NoticeBanner
    tone="demo"
    title={t('demoBannerTitle')}
    testId="demo-adapter-banner"
  >
    {t('demoBannerBody')}
  </NoticeBanner>

  <Card testId="quick-join-card">
    <form class="quick-join-form" onsubmit={handleJoinSubmit} novalidate>
      <div class="quick-join-head">
        <h2>{t('catalogueQuickJoinTitle')}</h2>
        <p class="muted">{t('catalogueQuickJoinHint')}</p>
      </div>
      <div class="quick-join-fields">
        <TextField
          id="join-room-code"
          label={t('catalogueQuickJoinCodeLabel')}
          bind:value={joinCode}
          placeholder={t('catalogueQuickJoinCodePlaceholder')}
          error={joinError}
          maxlength={16}
          monospace
          testId="quick-join-code-input"
        />
        <TextField
          id="join-player-name"
          label={t('catalogueQuickJoinNameLabel')}
          bind:value={joinName}
          placeholder={t('catalogueQuickJoinNamePlaceholder')}
          maxlength={24}
          testId="quick-join-name-input"
        />
        <div class="quick-join-submit">
          <Button type="submit" variant="secondary" testId="quick-join-submit">
            {t('catalogueQuickJoinSubmit')}
          </Button>
        </div>
      </div>
    </form>
  </Card>

  <section class="filters-bar" aria-label={t('catalogueSearchLabel')}>
    <TextField
      id="catalogue-search"
      type="search"
      label={t('catalogueSearchLabel')}
      bind:value={searchQuery}
      placeholder={t('catalogueSearchPlaceholder')}
      testId="catalogue-search-input"
    />
    <SelectField
      id="catalogue-players-filter"
      label={t('cataloguePlayersFilterLabel')}
      value={playerFilter}
      options={playerOptions}
      testId="catalogue-players-filter"
      onchange={(val) => {
        playerFilter = val as 'all' | '2' | '3-4' | '5+';
      }}
    />
    <SelectField
      id="catalogue-mode-filter"
      label={t('catalogueModeFilterLabel')}
      value={modeFilter}
      options={modeOptions}
      testId="catalogue-mode-filter"
      onchange={(val) => {
        modeFilter = val as 'all' | 'online' | 'local';
      }}
    />
  </section>

  {#if filteredGames.length === 0}
    <Card testId="catalogue-empty">
      <div class="empty-state">
        <h2>{t('catalogueEmptyTitle')}</h2>
        <p class="muted">{t('catalogueEmptyBody')}</p>
        <div>
          <Button variant="secondary" onclick={resetFilters}>
            {t('catalogueClearFilters')}
          </Button>
        </div>
      </div>
    </Card>
  {:else}
    <div class="game-grid">
      {#each filteredGames as game (game.gameId)}
        <Card testId={`game-card-${game.gameId}`}>
          <article class="game-card-body">
            <div class="game-card-top">
              <GameEmblem kind={game.emblemKind} />
              <div class="game-card-titles">
                <h2 class="game-title">{t(game.nameKey)}</h2>
                <p class="muted game-meta">
                  {formatPlayerCount(game)} · {infoLabel(game)}
                </p>
              </div>
            </div>

            <p class="game-desc">{t(game.descriptionKey)}</p>

            <div class="mode-tags">
              {#if game.supportedModes.online}
                <span class="tag">{t('catalogueModeTagOnline')}</span>
              {/if}
              {#if game.supportedModes.bots}
                <span class="tag">{t('catalogueModeTagBots')}</span>
              {/if}
              {#if game.supportedModes.hotseat}
                <span class="tag">{t('catalogueModeTagHotseat')}</span>
              {/if}
            </div>

            <div class="card-actions">
              {#if game.supportedModes.online}
                <Button
                  variant="primary"
                  size="sm"
                  testId={`create-room-${game.gameId}`}
                  onclick={() => handleCreateRoom(game.gameId)}
                >
                  {t('actionCreateRoom')}
                </Button>
              {/if}
              {#if game.supportedModes.bots}
                <Button
                  variant="secondary"
                  size="sm"
                  testId={`play-bots-${game.gameId}`}
                  onclick={() => handlePlayLocal(game.gameId)}
                >
                  {t('actionPlayBots')}
                </Button>
              {/if}
              {#if game.supportedModes.hotseat}
                <Button
                  variant="ghost"
                  size="sm"
                  testId={`play-hotseat-${game.gameId}`}
                  onclick={() => handlePlayLocal(game.gameId)}
                >
                  {t('actionPlayLocal')}
                </Button>
              {/if}
            </div>
          </article>
        </Card>
      {/each}
    </div>
  {/if}
</div>

<style>
  .catalogue-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .page-hero {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .page-hero h1 {
    font-size: clamp(1.5rem, 3vw, 2rem);
    line-height: 1.2;
  }

  .hero-sub {
    margin-top: 0.3rem;
    max-width: 44rem;
  }

  .quick-join-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .quick-join-head h2 {
    font-size: 1.05rem;
  }

  .quick-join-head p {
    font-size: 0.875rem;
    margin-top: 0.2rem;
  }

  .quick-join-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    gap: var(--space-3);
    align-items: end;
  }

  .quick-join-submit {
    display: flex;
    align-items: flex-end;
  }

  .filters-bar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12.5rem), 1fr));
    gap: var(--space-3);
  }

  .game-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.5rem), 1fr));
    gap: var(--space-4);
  }

  .game-card-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    height: 100%;
  }

  .game-card-top {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
  }

  .game-card-titles {
    min-width: 0;
  }

  .game-title {
    font-size: 1.1rem;
    line-height: 1.25;
  }

  .game-meta {
    font-size: 0.82rem;
    margin-top: 0.15rem;
  }

  .game-desc {
    font-size: 0.9rem;
    color: var(--text-secondary);
    flex: 1;
  }

  .mode-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .tag {
    font-size: 0.78rem;
    font-weight: 600;
    padding: 0.16rem 0.5rem;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
    background-color: var(--bg-subtle);
    color: var(--text-secondary);
  }

  .card-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-top: var(--space-1);
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
</style>
