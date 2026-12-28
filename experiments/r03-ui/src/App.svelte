<script lang="ts">
  import { preferences } from './lib/preferences.svelte.ts';
  import { router } from './lib/router.svelte.ts';
  import { swClient } from './lib/sw-client.svelte.ts';
  import { t } from './lib/i18n.ts';
  import CatalogueScreen from './screens/CatalogueScreen.svelte';
  import LobbyScreen from './screens/LobbyScreen.svelte';
  import GameScreen from './screens/GameScreen.svelte';
  import SettingsScreen from './screens/SettingsScreen.svelte';

  function handleNavClick(event: MouseEvent, path: string): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    router.navigate(path);
  }
</script>

<a class="skip-link" href="#main-content">{t(preferences.locale, 'skipToContent')}</a>

<div class="app-shell">
  <header class="top-bar">
    <div class="top-bar-inner">
      <a
        class="brand"
        href={router.href('/')}
        onclick={(e) => handleNavClick(e, '/')}
      >
        {t(preferences.locale, 'appName')}
      </a>

      <nav class="main-nav" aria-label="Primary">
        <a
          class="nav-link"
          aria-current={router.current.screen === 'catalogue' ? 'page' : undefined}
          href={router.href('/')}
          onclick={(e) => handleNavClick(e, '/')}
        >
          {t(preferences.locale, 'navCatalogue')}
        </a>
        <a
          class="nav-link"
          aria-current={router.current.screen === 'lobby' ? 'page' : undefined}
          href={router.href('/room/K7M2')}
          onclick={(e) => handleNavClick(e, '/room/K7M2')}
        >
          {t(preferences.locale, 'navLobby')}
        </a>
        <a
          class="nav-link"
          aria-current={router.current.screen === 'settings' ? 'page' : undefined}
          href={router.href('/settings')}
          onclick={(e) => handleNavClick(e, '/settings')}
        >
          {t(preferences.locale, 'navSettings')}
        </a>
      </nav>
    </div>
  </header>

  {#if swClient.offline}
    <div class="status-strip" role="status" data-testid="offline-banner">
      <div class="container">{t(preferences.locale, 'offlineBanner')}</div>
    </div>
  {/if}

  {#if swClient.updateAvailable}
    <div class="status-strip update-strip" role="status" data-testid="sw-update-banner">
      <div class="container update-inner">
        <span>{t(preferences.locale, 'updateBanner')}</span>
        <button
          type="button"
          class="btn btn-primary"
          onclick={() => swClient.applyUpdate()}
          data-testid="sw-apply-update-btn"
        >
          {t(preferences.locale, 'updateAction')}
        </button>
      </div>
    </div>
  {/if}

  <main id="main-content" class={['main-content', router.current.screen === 'game' && 'game-main']}>
    {#if router.current.screen === 'catalogue'}
      <CatalogueScreen />
    {:else if router.current.screen === 'lobby'}
      <LobbyScreen code={router.current.code} />
    {:else if router.current.screen === 'game'}
      <GameScreen
        gameId={router.current.gameId}
        roomCode={router.current.roomCode}
        mode={router.current.mode}
      />
    {:else if router.current.screen === 'settings'}
      <SettingsScreen />
    {:else}
      <section class="panel not-found">
        <h1>{t(preferences.locale, 'notFoundTitle')}</h1>
        <p class="muted mono">{router.current.rawPath}</p>
        <button type="button" class="btn btn-primary" onclick={() => router.navigate('/')}>
          {t(preferences.locale, 'notFoundBack')}
        </button>
      </section>
    {/if}
  </main>
</div>

<style>
  .skip-link {
    position: absolute;
    left: -9999px;
    top: 0;
    padding: 0.75rem 1rem;
    background-color: var(--accent-primary);
    color: var(--accent-primary-ink);
    z-index: 100;
  }

  .skip-link:focus {
    left: 0.5rem;
    top: 0.5rem;
  }

  .app-shell {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }

  .top-bar {
    background-color: var(--bg-surface);
    border-bottom: 1px solid var(--border-subtle);
  }

  .top-bar-inner {
    max-width: 1120px;
    margin: 0 auto;
    padding: 0.25rem max(0.75rem, env(safe-area-inset-right)) 0.25rem max(0.75rem, env(safe-area-inset-left));
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.75rem;
  }

  .brand {
    font-weight: 600;
    font-size: 0.9375rem;
    letter-spacing: -0.01em;
    text-decoration: none;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }

  .main-nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .nav-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 0.625rem;
    text-decoration: none;
    color: var(--text-secondary);
    border-bottom: 2px solid transparent;
    font-size: 0.9375rem;
  }

  .nav-link:hover {
    color: var(--text-primary);
  }

  .nav-link[aria-current='page'] {
    color: var(--text-primary);
    border-bottom-color: var(--accent-primary);
    font-weight: 500;
  }

  .status-strip {
    background-color: var(--bg-elevated);
    border-bottom: 1px solid var(--border-subtle);
    font-size: 0.875rem;
    padding: 0.5rem max(0.75rem, env(safe-area-inset-right)) 0.5rem max(0.75rem, env(safe-area-inset-left));
  }

  .container {
    max-width: 1120px;
    margin: 0 auto;
  }

  .update-inner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .main-content {
    width: 100%;
    max-width: 1120px;
    margin: 0 auto;
    padding: 1rem max(0.75rem, env(safe-area-inset-right)) 2rem max(0.75rem, env(safe-area-inset-left));
    flex: 1;
  }

  @media (max-width: 389px) {
    .main-content.game-main {
      padding-left: max(0.5rem, env(safe-area-inset-left));
      padding-right: max(0.5rem, env(safe-area-inset-right));
    }
  }

  .not-found {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.75rem;
    max-width: 480px;
  }
</style>
