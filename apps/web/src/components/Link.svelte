<script lang="ts">
  import type { Snippet } from 'svelte';
  import { router } from '../lib/router/router';

  interface Props {
    to: string;
    class?: string;
    label?: string | undefined;
    testId?: string | undefined;
    children: Snippet;
  }

  let {
    to,
    class: className = 'text-link',
    label = undefined,
    testId = undefined,
    children,
  }: Props = $props();

  function follow(event: MouseEvent): void {
    // Leave new tabs and windows to the browser.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    router.navigate(to);
  }
</script>

<a
  href={router.href(to)}
  class={className}
  aria-label={label}
  data-testid={testId}
  onclick={follow}
>
  {@render children()}
</a>

<style>
  .text-link {
    display: inline-flex;
    align-items: center;
    min-width: 44px;
    min-height: 44px;
    font-weight: 600;
    text-underline-offset: 4px;
  }
</style>
