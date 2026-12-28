<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { NoticeTone } from '../tokens';

  interface Props {
    tone?: NoticeTone;
    title?: string | undefined;
    role?: 'status' | 'alert' | 'note' | 'region';
    testId?: string | undefined;
    children: Snippet;
  }

  let {
    tone = 'info',
    title = undefined,
    role = 'note',
    testId = undefined,
    children,
  }: Props = $props();
</script>

<div class={['ui-notice', `ui-notice-${tone}`]} {role} data-testid={testId}>
  <span class="ui-notice-icon" aria-hidden="true">
    {#if tone === 'ok'}
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
        <circle
          cx="8"
          cy="8"
          r="6.5"
          stroke="currentColor"
          stroke-width="1.6"
        />
        <path
          d="M5 8.2 7.1 10.3 11.2 5.9"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    {:else if tone === 'warn'}
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
        <path
          d="M8 2 14.5 13.5H1.5L8 2Z"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linejoin="round"
        />
        <path
          d="M8 6.2V9.5M8 11.6h.01"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
        />
      </svg>
    {:else if tone === 'danger'}
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
        <rect
          x="2"
          y="2"
          width="12"
          height="12"
          rx="2"
          stroke="currentColor"
          stroke-width="1.5"
        />
        <path
          d="M5.5 5.5 10.5 10.5M10.5 5.5 5.5 10.5"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
        />
      </svg>
    {:else if tone === 'demo'}
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
        <polygon
          points="8,1.5 14.5,8 8,14.5 1.5,8"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linejoin="round"
        />
        <circle cx="8" cy="8" r="2" fill="currentColor" />
      </svg>
    {:else}
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none">
        <circle
          cx="8"
          cy="8"
          r="6.5"
          stroke="currentColor"
          stroke-width="1.5"
        />
        <path
          d="M8 7.2V11.2M8 5h.01"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
        />
      </svg>
    {/if}
  </span>
  <div class="ui-notice-body">
    {#if title}
      <p class="ui-notice-title">{title}</p>
    {/if}
    <div class="ui-notice-content">
      {@render children()}
    </div>
  </div>
</div>

<style>
  .ui-notice {
    display: flex;
    align-items: flex-start;
    gap: 0.65rem;
    padding: 0.75rem 0.9rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--status-info-border);
    background-color: var(--status-info-bg);
    color: var(--status-info-text);
    min-width: 0;
  }

  .ui-notice-ok {
    border-color: var(--status-ok-border);
    background-color: var(--status-ok-bg);
    color: var(--status-ok-text);
  }

  .ui-notice-warn {
    border-color: var(--status-warn-border);
    background-color: var(--status-warn-bg);
    color: var(--status-warn-text);
  }

  .ui-notice-danger {
    border-color: var(--status-danger-border);
    background-color: var(--status-danger-bg);
    color: var(--status-danger-text);
  }

  .ui-notice-demo {
    border-color: var(--status-demo-border);
    background-color: var(--status-demo-bg);
    color: var(--status-demo-text);
  }

  .ui-notice-icon {
    flex-shrink: 0;
    margin-top: 0.15rem;
    display: inline-flex;
  }

  .ui-notice-body {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    flex: 1;
  }

  .ui-notice-title {
    font-weight: 700;
    font-size: 0.9375rem;
  }

  .ui-notice-content {
    font-size: 0.875rem;
    line-height: 1.45;
  }
</style>
