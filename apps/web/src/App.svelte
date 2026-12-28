<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { ToastRegion } from '@masa/ui/components';
  import { connection, toastController } from './lib/connection/store';
  import { focusElementById } from './lib/dom';
  import { tLocale } from './lib/i18n';
  import { preferences } from './lib/preferences/preferences';
  import { router } from './lib/router/router';
  import AboutScreen from './screens/AboutScreen.svelte';
  import CatalogueScreen from './screens/CatalogueScreen.svelte';
  import ErrorScreen from './screens/ErrorScreen.svelte';
  import LobbyScreen from './screens/LobbyScreen.svelte';
  import ResultScreen from './screens/ResultScreen.svelte';
  import SettingsScreen from './screens/SettingsScreen.svelte';
  import TableScreen from './screens/TableScreen.svelte';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
  const route = $derived($router.current);
  const snapshot = $derived($connection);

  function go(event: { preventDefault(): void }, path: string): void {
    event.preventDefault();
    router.navigate(path);
  }

  function handleSkip(event: { preventDefault(): void }): void {
    event.preventDefault();
    focusElementById('main');
  }

  function toggleTheme(): void {
    preferences.setTheme($preferences.theme === 'dark' ? 'light' : 'dark');
  }

  function toggleLocale(): void {
    preferences.setLocale($preferences.locale === 'tr' ? 'en' : 'tr');
  }

  const activeLobbyPath = $derived(
    snapshot.roomCode ? `/room/${snapshot.roomCode}` : '/room/M4SA7K2P',
  );
</script>

<div class="app-shell">
  <a
    href="#main"
    class="skip-link"
    data-testid="skip-link"
    onclick={handleSkip}
  >
    {t('skipToContent')}
  </a>

  <header class="site-header">
    <div class="header-inner">
      <a
        href={router.href('/')}
        class="brand"
        data-testid="brand-link"
        onclick={(e) => go(e, '/')}
      >
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
            <rect
              x="2.5"
              y="2.5"
              width="19"
              height="19"
              rx="5"
              stroke="currentColor"
              stroke-width="2"
            />
            <circle cx="9" cy="9" r="2.2" fill="var(--accent-primary)" />
            <circle cx="15" cy="15" r="2.2" fill="var(--accent-secondary)" />
          </svg>
        </span>
        <span class="brand-name">{t('appName')}</span>
      </a>

      <nav class="primary-nav" aria-label={t('navPrimaryLabel')}>
        <a
          href={router.href('/')}
          class={['nav-link', route.screen === 'catalogue' ? 'nav-active' : '']}
          aria-current={route.screen === 'catalogue' ? 'page' : undefined}
          data-testid="nav-catalogue"
          onclick={(e) => go(e, '/')}
        >
          {t('navCatalogue')}
        </a>
        <a
          href={router.href(activeLobbyPath)}
          class={['nav-link', route.screen === 'lobby' ? 'nav-active' : '']}
          aria-current={route.screen === 'lobby' ? 'page' : undefined}
          data-testid="nav-lobby"
          onclick={(e) => go(e, activeLobbyPath)}
        >
          {t('navLobby')}
        </a>
        <a
          href={router.href('/settings')}
          class={['nav-link', route.screen === 'settings' ? 'nav-active' : '']}
          aria-current={route.screen === 'settings' ? 'page' : undefined}
          data-testid="nav-settings"
          onclick={(e) => go(e, '/settings')}
        >
          {t('navSettings')}
        </a>
        <a
          href={router.href('/about')}
          class={['nav-link', route.screen === 'about' ? 'nav-active' : '']}
          aria-current={route.screen === 'about' ? 'page' : undefined}
          data-testid="nav-about"
          onclick={(e) => go(e, '/about')}
        >
          {t('navAbout')}
        </a>
      </nav>

      <div class="header-controls">
        <button
          type="button"
          class="icon-btn"
          aria-label={t('quickLocaleLabel')}
          data-testid="quick-locale-btn"
          onclick={toggleLocale}
        >
          {t('quickLocaleSwitch')}
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-label={$preferences.theme === 'dark'
            ? t('quickThemeToLight')
            : t('quickThemeToDark')}
          data-testid="quick-theme-btn"
          onclick={toggleTheme}
        >
          {#if $preferences.theme === 'dark'}
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="10"
                cy="10"
                r="4"
                stroke="currentColor"
                stroke-width="1.8"
              />
              <path
                d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M15.7 4.3l-1.4 1.4M5.7 14.3l-1.4 1.4"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
            </svg>
          {:else}
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M15.6 12.8A6.5 6.5 0 0 1 7.2 4.4 6.5 6.5 0 1 0 15.6 12.8Z"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
            </svg>
          {/if}
        </button>
      </div>
    </div>
  </header>

  <main id="main" class="site-main" tabindex="-1">
    {#if route.screen === 'catalogue'}
      <CatalogueScreen />
    {:else if route.screen === 'lobby'}
      <LobbyScreen
        roomCode={route.code}
        initialPreJoin={route.preJoin}
        invitedGameId={route.invitedGameId}
      />
    {:else if route.screen === 'table'}
      <TableScreen gameId={route.gameId} />
    {:else if route.screen === 'result'}
      <ResultScreen />
    {:else if route.screen === 'settings'}
      <SettingsScreen />
    {:else if route.screen === 'about'}
      <AboutScreen />
    {:else}
      <ErrorScreen kind={route.kind} />
    {/if}
  </main>

  <footer class="site-footer">
    <div class="footer-inner">
      <p class="muted footer-copy">{t('footerSummary')}</p>
      <nav class="footer-links" aria-label={t('footerNavLabel')}>
        <a
          href={router.href('/settings')}
          class="footer-link"
          data-testid="footer-settings-link"
          onclick={(e) => go(e, '/settings')}
        >
          {t('navSettings')}
        </a>
        <a
          href={router.href('/about')}
          class="footer-link"
          data-testid="footer-about-link"
          onclick={(e) => go(e, '/about')}
        >
          {t('navAbout')}
        </a>
      </nav>
    </div>
  </footer>

  <ToastRegion controller={toastController} dismissLabel={t('actionDismiss')} />
</div>

<style>
  .app-shell {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }

  .site-header {
    border-bottom: 1px solid var(--border-subtle);
    background-color: var(--bg-surface);
  }

  .header-inner {
    max-width: 72rem;
    margin-inline: auto;
    padding: 0.65rem var(--space-4);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    min-height: 44px;
    text-decoration: none;
    font-weight: 800;
    font-size: 1.15rem;
    letter-spacing: -0.01em;
  }

  .brand-mark {
    display: inline-flex;
    color: var(--text-primary);
  }

  .primary-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem;
  }

  .nav-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0.4rem 0.7rem;
    border-radius: var(--radius-sm);
    text-decoration: none;
    font-weight: 600;
    font-size: 0.92rem;
    color: var(--text-secondary);
    transition: border-color var(--motion-duration) var(--motion-ease);
  }

  .nav-link:hover {
    background-color: var(--bg-elevated);
    color: var(--text-primary);
  }

  .nav-active {
    background-color: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: inset 0 -2px 0 var(--accent-primary);
  }

  .header-controls {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .icon-btn {
    min-width: 44px;
    min-height: 44px;
    padding: 0 0.6rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    background-color: var(--bg-elevated);
    color: var(--text-primary);
    font-weight: 700;
    font-size: 0.85rem;
    cursor: pointer;
  }

  .site-main {
    flex: 1;
    width: 100%;
    max-width: 72rem;
    margin-inline: auto;
    padding: var(--space-5) var(--space-4) var(--space-8);
  }

  .site-main:focus {
    outline: none;
  }

  .site-main:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: -4px;
  }

  .site-footer {
    border-top: 1px solid var(--border-subtle);
    background-color: var(--bg-surface);
  }

  .footer-inner {
    max-width: 72rem;
    margin-inline: auto;
    padding: var(--space-3) var(--space-4);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .footer-copy {
    font-size: 0.85rem;
  }

  .footer-links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
  }

  .footer-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-secondary);
    text-underline-offset: 3px;
  }

  .footer-link:hover {
    color: var(--text-primary);
  }

  @media (max-width: 640px) {
    .header-inner {
      padding: 0.45rem var(--space-3);
      gap: 0.35rem;
    }

    .brand {
      order: 1;
    }

    .header-controls {
      order: 2;
    }

    .primary-nav {
      order: 3;
      flex-basis: 100%;
      justify-content: space-between;
      border-top: 1px solid var(--border-subtle);
      padding-top: 0.25rem;
      gap: 0.15rem;
    }

    .nav-link {
      padding: 0.35rem 0.45rem;
      font-size: 0.84rem;
    }

    .site-main,
    .footer-inner {
      padding-inline: var(--space-3);
    }
  }
</style>
