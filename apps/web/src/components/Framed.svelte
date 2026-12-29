<script lang="ts">
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';
</script>

<!-- All that a foreign page gets to see when it shows this one inside itself. -->
<main class="framed">
  <h1>masa</h1>
  <p>{tLocale($preferences.locale, 'framedBody')}</p>
  <a
    href={import.meta.env.BASE_URL}
    target="_blank"
    rel="noopener"
    data-testid="framed-open"
  >
    {tLocale($preferences.locale, 'framedOpen')}
  </a>
</main>

<style>
  .framed {
    width: min(560px, 100% - 24px);
    margin: 24px auto;
    padding: 26px 32px 30px;
    background: var(--paper);
  }
  a {
    display: inline-block;
    padding: 12px 0;
    font-weight: 700;
  }
</style>
