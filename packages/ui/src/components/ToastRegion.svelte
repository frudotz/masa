<script lang="ts">
  import type { ToastController, ToastItem } from '../toast';

  interface Props {
    controller: ToastController;
    dismissLabel: string;
  }

  let { controller, dismissLabel }: Props = $props();
  let items = $state<readonly ToastItem[]>([]);

  $effect(() => {
    return controller.subscribe((next) => {
      items = next;
    });
  });
</script>

<div
  class="ui-toast-region"
  role="status"
  aria-live="polite"
  aria-atomic="false"
  data-testid="toast-region"
>
  {#each items as item (item.id)}
    <div class={['ui-toast', `ui-toast-${item.tone}`]} data-testid="toast-item">
      <span class="ui-toast-message">{item.message}</span>
      <button
        type="button"
        class="ui-toast-dismiss"
        aria-label={dismissLabel}
        onclick={() => controller.dismiss(item.id)}
      >
        <svg
          viewBox="0 0 16 16"
          width="14"
          height="14"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M4 4 12 12M12 4 4 12"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>
  {/each}
</div>

<style>
  .ui-toast-region {
    position: fixed;
    right: var(--space-3);
    bottom: var(--space-3);
    left: var(--space-3);
    z-index: var(--z-toast);
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--space-2);
    pointer-events: none;
  }

  .ui-toast {
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    width: min(24rem, 100%);
    padding: 0.55rem 0.6rem 0.55rem 0.85rem;
    border-radius: var(--radius-md);
    border: 1px solid var(--status-info-border);
    background-color: var(--status-info-bg);
    color: var(--status-info-text);
    box-shadow: var(--shadow-card);
  }

  .ui-toast-ok {
    border-color: var(--status-ok-border);
    background-color: var(--status-ok-bg);
    color: var(--status-ok-text);
  }

  .ui-toast-warn {
    border-color: var(--status-warn-border);
    background-color: var(--status-warn-bg);
    color: var(--status-warn-text);
  }

  .ui-toast-danger {
    border-color: var(--status-danger-border);
    background-color: var(--status-danger-bg);
    color: var(--status-danger-text);
  }

  .ui-toast-demo {
    border-color: var(--status-demo-border);
    background-color: var(--status-demo-bg);
    color: var(--status-demo-text);
  }

  .ui-toast-message {
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.35;
    min-width: 0;
  }

  .ui-toast-dismiss {
    flex-shrink: 0;
    min-width: 44px;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: inherit;
    cursor: pointer;
  }

  .ui-toast-dismiss:hover {
    border-color: currentColor;
  }
</style>
