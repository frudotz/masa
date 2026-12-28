<script lang="ts">
  import { onMount } from 'svelte';
  import { Button, Notice } from '@masa/ui/components';
  import { tLocale } from '../src/lib/i18n';
  import { preferences } from '../src/lib/preferences/preferences';

  let visible = $state(false);

  onMount(() => {
    const show = () => (visible = true);
    window.addEventListener('vite:preloadError', show);
    return () => window.removeEventListener('vite:preloadError', show);
  });
</script>

{#if visible}
  <aside>
    <Notice role="alert" testId="pwa-asset-load-error">
      <p>{tLocale($preferences.locale, 'pwaAssetLoadError')}</p>
      {#snippet actions()}
        <Button onclick={() => window.location.reload()}>
          {tLocale($preferences.locale, 'pwaReloadPage')}
        </Button>
        <Button onclick={() => (visible = false)}>
          {tLocale($preferences.locale, 'actionClose')}
        </Button>
      {/snippet}
    </Notice>
  </aside>
{/if}

<style>
  aside {
    position: fixed;
    z-index: 10;
    inset-inline: 1rem;
    inset-block-end: 1rem;
    max-inline-size: 35rem;
    margin-inline: auto;
  }
</style>
