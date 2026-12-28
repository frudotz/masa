<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title?: string | undefined;
    /** `alert` interrupts a screen reader; `status` waits for a pause; `note` is silent. */
    role?: 'status' | 'alert' | 'note';
    testId?: string | undefined;
    children?: Snippet | undefined;
    actions?: Snippet | undefined;
  }

  let {
    title = undefined,
    role = 'status',
    testId = undefined,
    children = undefined,
    actions = undefined,
  }: Props = $props();
</script>

<!-- Something happened at the table: two ruled lines, a sentence, what to do. -->
<div class="ui-notice" {role} data-testid={testId}>
  {#if title}<p class="title">{title}</p>{/if}
  {#if children}<div class="body">{@render children()}</div>{/if}
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</div>

<style>
  .ui-notice {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 0;
    border-top: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
  }
  .title {
    font-size: 21px;
    font-weight: 700;
    line-height: 1.2;
  }
  .body {
    font-size: 17px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-top: 6px;
  }
</style>
