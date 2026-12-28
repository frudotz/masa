<script lang="ts">
  import { messages } from '@masa/i18n';
  import { focusOutlineOffset } from '@masa/ui';
</script>

<a href="#main" style:--focus-offset={focusOutlineOffset}>
  {messages.tr.skipToContent}
</a>
<main id="main" tabindex="-1">
  <h1>Masa</h1>
</main>

<style>
  main {
    max-width: 48rem;
    margin: 2rem auto;
    padding-inline: 1rem;
  }

  a:focus-visible {
    outline-offset: var(--focus-offset);
  }

  a:not(:focus) {
    position: absolute;
    clip-path: inset(50%);
  }
</style>
