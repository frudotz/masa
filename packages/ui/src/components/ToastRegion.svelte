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
    <div class="ui-toast" data-tone={item.tone} data-testid="toast-item">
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
    right: 16px;
    bottom: 16px;
    left: 16px;
    z-index: 60;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }
  .ui-toast {
    --focus: #fff;
    --focus-halo: #111;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 48px;
    padding: 2px 4px 2px 18px;
    border-radius: 8px;
    background: var(--ink);
    color: #fff;
    font-weight: 600;
    pointer-events: auto;
  }
  .ui-toast-dismiss {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 8px;
    background: none;
    cursor: pointer;
  }
</style>
