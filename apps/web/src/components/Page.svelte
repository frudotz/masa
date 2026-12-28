<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
  import Link from './Link.svelte';

  interface Props {
    title: string;
    testId: string;
    children: Snippet;
  }

  let { title, testId, children }: Props = $props();
</script>

<svelte:head><title>{title} · masa</title></svelte:head>

<!-- A sheet of paper on the table: settings, rules, licence. -->
<div class="page" data-testid={testId}>
  <header>
    <Link
      to="/"
      class="logo"
      label="masa, {tLocale($preferences.locale, 'actionHome')}"
    >
      masa
    </Link>
    <h1>{title}</h1>
  </header>
  <div class="sheet">{@render children()}</div>
</div>

<style>
  .page {
    width: min(760px, 100%);
    margin: 0 auto;
    padding: 18px 40px 48px;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 28px;
    margin-bottom: 16px;
  }
  h1 {
    font-size: 32px;
  }
  .sheet {
    padding: 26px 32px 30px;
    background: var(--paper);
    box-shadow: 0 5px 9px rgb(18 50 43 / 0.3);
  }
  @media (max-width: 760px) {
    .page {
      padding: 10px 12px 28px;
    }
    header {
      padding: 0 6px;
    }
    h1 {
      font-size: 26px;
    }
    .sheet {
      padding: 18px 18px 24px;
    }
  }
</style>
