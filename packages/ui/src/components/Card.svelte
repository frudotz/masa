<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    elevated?: boolean;
    compact?: boolean;
    testId?: string | undefined;
    children: Snippet;
  }

  let {
    elevated = false,
    compact = false,
    testId = undefined,
    children,
  }: Props = $props();
</script>

<section
  class={[
    'ui-card',
    elevated ? 'ui-card-elevated' : '',
    compact ? 'ui-card-compact' : '',
  ]}
  data-testid={testId}
>
  {@render children()}
</section>

<style>
  .ui-card {
    background-color: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    padding: var(--space-4);
    box-shadow: var(--shadow-card);
    min-width: 0;
  }

  .ui-card-elevated {
    background-color: var(--bg-elevated);
  }

  .ui-card-compact {
    padding: var(--space-3);
  }
</style>
