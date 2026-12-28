<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { ToastRegion } from '@masa/ui/components';
  import { toastController } from './lib/connection/store';
  import { focusElementById } from './lib/dom';
  import { tLocale } from './lib/i18n';
  import { preferences } from './lib/preferences/preferences';
  import { router } from './lib/router/router';
  import AboutScreen from './screens/AboutScreen.svelte';
  import ErrorScreen from './screens/ErrorScreen.svelte';
  import HomeScreen from './screens/HomeScreen.svelte';
  import ResultScreen from './screens/ResultScreen.svelte';
  import RoomScreen from './screens/RoomScreen.svelte';
  import RulesScreen from './screens/RulesScreen.svelte';
  import SettingsScreen from './screens/SettingsScreen.svelte';
  import SetupScreen from './screens/SetupScreen.svelte';
  import TableScreen from './screens/TableScreen.svelte';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
  const route = $derived($router.current);

  // Each game lies on its own surface; the room shows the floor around the table.
  $effect.pre(() => {
    document.documentElement.dataset['surface'] =
      route.screen === 'table'
        ? route.gameId
        : route.screen === 'lobby' || route.screen === 'setup'
          ? 'room'
          : 'table';
  });

  // Start reading at the top of a new screen, but leave the first page load alone.
  let previous: string | undefined;
  $effect(() => {
    const screen =
      route.screen === 'rules' ? `rules/${route.gameId}` : route.screen;
    if (previous !== undefined && previous !== screen) {
      window.scrollTo(0, 0);
      focusElementById('main');
    }
    previous = screen;
  });
</script>

<a
  href="#main"
  class="skip-link"
  data-testid="skip-link"
  onclick={(event) => {
    event.preventDefault();
    focusElementById('main');
  }}
>
  {t('skipToContent')}
</a>

<main id="main" tabindex="-1">
  {#if route.screen === 'catalogue'}
    <HomeScreen />
  {:else if route.screen === 'setup'}
    <SetupScreen gameId={route.gameId} />
  {:else if route.screen === 'lobby'}
    <RoomScreen roomCode={route.code} invitedGameId={route.invitedGameId} />
  {:else if route.screen === 'table'}
    {#key `${route.gameId} ${route.room}`}
      <TableScreen gameId={route.gameId} roomId={route.room} />
    {/key}
  {:else if route.screen === 'result'}
    <ResultScreen />
  {:else if route.screen === 'settings'}
    <SettingsScreen />
  {:else if route.screen === 'about'}
    <AboutScreen />
  {:else if route.screen === 'rules'}
    <RulesScreen gameId={route.gameId} />
  {:else}
    <ErrorScreen kind={route.kind} />
  {/if}
</main>

<ToastRegion controller={toastController} dismissLabel={t('actionClose')} />
